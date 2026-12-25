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

import { readHeld, writeAll } from "../../scripts/package-docs.mjs";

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
