// scripts/check-inbound.mjs, run as CI runs it, against a made-up export.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const WEB = join(__dirname, "..", "..");
const SCRIPT = join(WEB, "scripts", "check-inbound.mjs");
const { links } = JSON.parse(readFileSync(join(WEB, "schema", "inbound.json"), "utf8")) as { links: { path: string }[] };

describe("check-inbound.mjs", () => {
  let out: string;

  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "handbook-inbound-"));
    const pages = new Map<string, string[]>();
    for (const { path: href } of links) {
      const [path, anchor] = href.split("#");
      pages.set(path, [...(pages.get(path) ?? []), ...(anchor ? [anchor] : [])]);
    }
    for (const [path, anchors] of pages) {
      mkdirSync(join(out, path), { recursive: true });
      writeFileSync(join(out, path, "index.html"), anchors.map((id) => `<h2 id="${id}"></h2>`).join(""));
    }
  });

  afterAll(() => rmSync(out, { recursive: true, force: true }));

  const run = (dir: string) => spawnSync(process.execPath, [SCRIPT, dir], { cwd: WEB, encoding: "utf8" });

  // Audit pack-argus-handbook-b6585b1ad9: an absolute out-dir was looked up under web/.
  it("reads an absolute out-dir as it is, and a relative one from web/", () => {
    expect(links.length).toBeGreaterThan(0);
    for (const dir of [out, relative(WEB, out)]) {
      const res = run(dir);
      expect(res.stdout + res.stderr).toBe(`checked ${links.length} inbound links\n`);
      expect(res.status).toBe(0);
    }
  });

  it("fails when the pages are not there", () => {
    const res = run(join(out, "missing"));
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("BROKEN");
  });
});
