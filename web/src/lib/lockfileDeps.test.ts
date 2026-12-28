// Verifies patched transitive dependency versions in web/package-lock.json for audited CVEs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lock = JSON.parse(readFileSync(join(__dirname, "..", "..", "package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string }>;
};

const versionsOf = (pkg: string) =>
  Object.entries(lock.packages)
    .filter(([key]) => key.endsWith(`node_modules/${pkg}`))
    .map(([, meta]) => meta.version ?? "");

/** The lowest safe release of each major line in use. A line with no floor here counts as unsafe: look up its fix and add it. */
const FLOORS: Record<string, Record<number, string>> = {
  // CVE-2026-27903/27904 on 3.x; CVE-2026-140006 to 140008, 141514 and 118764 up to 11.0.10.
  minimatch: { 3: "3.1.4", 11: "11.0.10" },
  // CVE-2026-13149, CVE-2026-102276 and the later ones up to CVE-2026-102277.
  "brace-expansion": { 1: "1.1.21", 5: "5.0.12" },
  // CVE-2026-84375 and CVE-2026-59869.
  "js-yaml": { 4: "4.3.2" },
  // CVE-2026-112949 and CVE-2026-112950.
  "@vitest/mocker": { 4: "4.1.12", 5: "5.0.3" },
};

/** Whether `version` is a plain release at or above its major line's floor. Anything else, an empty string too, is not. */
function safe(pkg: string, version: string): boolean {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const floor = parts && FLOORS[pkg][Number(parts[1])];
  return Boolean(floor) && version.localeCompare(floor as string, "en", { numeric: true }) >= 0;
}

describe("package-lock.json security pins", () => {
  // Audit packs argus-handbook-326bbdde56, -9c96da413b, -b17ec80578, -da61b6b25d.
  it.each(Object.keys(FLOORS))("resolves no %s below its patched release", (pkg) => {
    const versions = versionsOf(pkg);
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.filter((version) => !safe(pkg, version))).toEqual([]);
  });

  it("refuses older releases, unknown major lines and missing versions, not only the audited ones", () => {
    for (const [pkg, version] of [
      ["minimatch", "10.2.4"],
      ["minimatch", "3.1.3"],
      ["minimatch", "11.0.9"],
      ["brace-expansion", "1.1.13"],
      ["brace-expansion", "5.0.4"],
      ["js-yaml", "4.1.0"],
      ["js-yaml", ""],
      ["@vitest/mocker", "4.1.11"],
    ]) {
      expect(safe(pkg, version), `${pkg} ${version}`).toBe(false);
    }
    expect(safe("minimatch", "11.0.23")).toBe(true);
  });
});
