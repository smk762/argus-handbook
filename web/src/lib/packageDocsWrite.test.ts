import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const restoreFail = vi.hoisted(() => ({ dest: null as string | null }));

vi.mock("node:fs/promises", async () => {
  const real = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (restoreFail.dest && to === restoreFail.dest && from.includes(".old-")) throw new Error("restore rename failed");
      return real.rename(from, to);
    },
  };
});

import { readBlob, readHeld, readPackageFiles, versionAt, writeAll } from "../../scripts/package-docs.mjs";

/** Every file under `dir`, relative, with its text. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      out[path.slice(dir.length + 1)] = readFileSync(path, "utf8");
    }
  }
  return out;
}

describe("readHeld", () => {
  it("skips a held file that is not in the commit and keeps the rest", () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((message?: unknown) => {
      lines.push(String(message));
    });
    const show = (path: string) => {
      if (path === "gone.md") throw new Error("exists on disk, but not in 'abc'");
      return "kept";
    };
    try {
      expect(readHeld({ repo: "smk762/argus-mint", held: ["gone.md", "keep.md"] }, show)).toEqual({ "keep.md": "kept" });
    } finally {
      spy.mockRestore();
    }
    expect(lines.join("\n")).toContain("smk762/argus-mint gone.md is listed as held but is not in this commit");
  });
});

// Audit pack-argus-handbook-12e2364b6c: only git exit status 1 means 'not an ancestor'; other git failures must throw.
describe("versionAt", () => {
  it("rethrows non-1 git errors from merge-base --is-ancestor instead of treating them as not-an-ancestor", () => {
    const git = (...args: string[]) => {
      if (args[0] === "tag") return Buffer.from("v0.2.0  aaa\nv0.1.0  bbb\n");
      if (args[0] === "rev-list" && args[1] === "--parents") return Buffer.from(`${args[4]} parent1\n`);
      if (args[0] === "merge-base") {
        const err = Object.assign(new Error("fatal: bad object"), { status: 128 });
        throw err;
      }
      throw new Error(`unexpected git call: ${args.join(" ")}`);
    };
    expect(() => versionAt(git, "headsha")).toThrow(/fatal: bad object/);
  });

  it("treats exit status 1 from merge-base --is-ancestor as not-an-ancestor", () => {
    const git = (...args: string[]) => {
      if (args[0] === "tag") return Buffer.from("v0.2.0  aaa\nv0.1.0  bbb\n");
      if (args[0] === "rev-list" && args[1] === "--parents") return Buffer.from(`${args[4]} parent1\n`);
      if (args[0] === "merge-base") {
        if (args[2] === "aaa") throw Object.assign(new Error("not ancestor"), { status: 1 });
        return Buffer.from("");
      }
      if (args[0] === "rev-list" && args[1] === "--count") return Buffer.from("0\n");
      if (args[0] === "rev-parse") return Buffer.from("headsha\n");
      throw new Error(`unexpected git call: ${args.join(" ")}`);
    };
    expect(versionAt(git, "headsha")).toBe("0.1.0");
  });
});

// Audit pack-argus-handbook-9cef68274c & pack-argus-handbook-8ae91047cf: refuse symlinks and collect missing doc/image errors with context.
describe("readBlob and readPackageFiles", () => {
  it("refuses symlink entries (mode 120000) instead of importing link target text", () => {
    const git = (...args: string[]) => {
      if (args[0] === "ls-tree") return Buffer.from("120000 blob deadbeef\tREADME.md\0");
      return Buffer.from("../secret.md");
    };
    expect(() => readBlob(git, "abcdef1234567890", "README.md")).toThrow(/non-file entry \(mode 120000\)/);
  });

  it("collects missing image references with package and doc context instead of aborting on the first one", () => {
    const files: Record<string, { mode: string; content: string }> = {
      "README.md": { mode: "100644", content: "# Demo\n![a](docs/missing-a.png)\n![b](docs/missing-b.png)\n" },
    };
    const git = (...args: string[]) => {
      if (args[0] === "ls-tree" && args[2] === "--name-only") return Buffer.from("");
      if (args[0] === "ls-tree") {
        const path = args[4];
        const entry = files[path];
        return entry ? Buffer.from(`${entry.mode} blob 123456\t${path}\0`) : Buffer.from("");
      }
      if (args[0] === "show") {
        const path = args[1].split(":")[1];
        return Buffer.from(files[path].content);
      }
      throw new Error(`unexpected git call: ${args.join(" ")}`);
    };
    const pkg = { short: "demo", repo: "smk762/argus-demo", docs: ["README.md"] };
    const result = readPackageFiles(pkg, "abcdef1234567890", git);
    expect(result.problems).toHaveLength(2);
    expect(result.problems[0]).toContain("smk762/argus-demo docs/missing-a.png (referenced from README.md)");
    expect(result.problems[1]).toContain("smk762/argus-demo docs/missing-b.png (referenced from README.md)");
  });
});

describe("docs:pull's write (writeAll)", () => {
  let root: string;
  let content: string;
  let images: string;
  let record: string;
  let before: Record<string, string>;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "package-docs-write-"));
    content = join(root, "content", "pkg");
    images = join(root, "images", "pkg");
    record = join(root, "docs.json");
    mkdirSync(join(content, "docs"), { recursive: true });
    mkdirSync(images, { recursive: true });
    writeFileSync(join(content, "README.md"), "old readme");
    writeFileSync(join(content, "docs", "gone.md"), "old page");
    writeFileSync(join(images, "a.png"), "old image");
    writeFileSync(record, "old record");
    before = tree(root);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("replaces each directory with exactly the new files, then the record", async () => {
    await writeAll(
      new Map([
        [content, { "README.md": "new readme", "docs/new.md": "new page" }],
        [images, {}],
      ]),
      record,
      "new record",
    );
    expect(tree(root)).toEqual({ "content/pkg/README.md": "new readme", "content/pkg/docs/new.md": "new page", "docs.json": "new record" });
  });

  it("leaves the docs and the record as they were when a file can't be written", async () => {
    const dirs = new Map<string, Record<string, string>>([
      [content, { "README.md": "new readme" }],
      [images, { "../../escape.png": "x" }],
    ]);
    await expect(writeAll(dirs, record, "new record")).rejects.toThrow(/outside/);
    expect(tree(root)).toEqual(before);
  });

  it("puts every swapped directory back when the record can't be written", async () => {
    const dirs = new Map<string, Record<string, string>>([
      [content, { "README.md": "new readme" }],
      [images, { "b.png": "new image" }],
    ]);
    // A non-empty directory where the record goes: staging and the swaps succeed, the record's rename fails.
    const blocked = join(root, "blocked.json");
    mkdirSync(blocked);
    writeFileSync(join(blocked, "keep"), "x");
    before = tree(root);
    await expect(writeAll(dirs, blocked, "new record")).rejects.toThrow();
    expect(tree(root)).toEqual(before);
  });

  // Audit pack-argus-handbook-57539175fa: a failed restore of one directory must not skip the rest or hide the original error.
  it("restores the other directories when one rollback rename fails", async () => {
    const dirs = new Map<string, Record<string, string>>([
      [content, { "README.md": "new readme" }],
      [images, { "b.png": "new image" }],
    ]);
    const blocked = join(root, "blocked.json");
    mkdirSync(blocked);
    writeFileSync(join(blocked, "keep"), "x");
    restoreFail.dest = images;
    try {
      await expect(writeAll(dirs, blocked, "new record")).rejects.toThrow(/EISDIR/);
    } finally {
      restoreFail.dest = null;
    }
    expect(readFileSync(join(content, "README.md"), "utf8")).toBe("old readme");
    expect(readFileSync(join(content, "docs", "gone.md"), "utf8")).toBe("old page");
    // Staging copies sit beside the directories they replace, not at the top (pack-argus-handbook-871f2fe8b2).
    const left = readdirSync(root, { recursive: true, encoding: "utf8" });
    expect(left.filter((name) => name.includes(".tmp-") || name.includes(".staging-"))).toEqual([]);
  });
});
