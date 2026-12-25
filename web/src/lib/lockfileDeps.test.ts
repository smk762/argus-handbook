// Verifies patched transitive dependency versions in web/package-lock.json for audited CVEs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lock = JSON.parse(readFileSync(join(__dirname, "..", "..", "package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string }>;
};

const versionsOf = (pkg: string) =>
  Object.entries(lock.packages)
    .filter(([key]) => new RegExp(`(^|/)${pkg}$`).test(key))
    .map(([, meta]) => meta.version ?? "");

describe("package-lock.json security pins", () => {
  // Audit pack-argus-handbook-326bbdde56: minimatch 10.2.5 CVE-2026-140006 / CVE-2026-118764
  it("upgrades minimatch past 10.2.5", () => {
    const versions = versionsOf("minimatch");
    expect(versions.length).toBeGreaterThan(0);
    expect(versions).not.toContain("10.2.5");
  });

  // Audit pack-argus-handbook-9c96da413b: brace-expansion 1.1.14 and 5.0.5 CVE-2026-13149 / CVE-2026-102276
  it("upgrades brace-expansion past 1.1.14 and 5.0.5", () => {
    const versions = versionsOf("brace-expansion");
    expect(versions.length).toBeGreaterThan(0);
    expect(versions).not.toContain("1.1.14");
    expect(versions).not.toContain("5.0.5");
  });

  // Audit pack-argus-handbook-b17ec80578: js-yaml 4.1.1 CVE-2026-84375 / CVE-2026-59869 / GHSA-5p4m-2wfm-xmqj
  it("upgrades js-yaml past 4.1.1", () => {
    const versions = versionsOf("js-yaml");
    expect(versions.length).toBeGreaterThan(0);
    expect(versions).not.toContain("4.1.1");
  });
});
