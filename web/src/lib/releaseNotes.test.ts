// release.yml's notes: the tag's CHANGELOG.md section, and a failure when there is none (#80).
// The job's own script is run here on a sample changelog, and the workflow's permissions are read.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const GITHUB = join(__dirname, "..", "..", "..", ".github");
const SCRIPT = join(GITHUB, "scripts", "release-notes.sh");
const RELEASE = join(GITHUB, "workflows", "release.yml");

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- Not released yet.

## [0.2.0] - 2026-12-25

### Added

- A second thing.

### Fixed

- A fix.

## [0.2.0-rc1] - 2026-12-20

## [0.1.0] - 2026-11-20

### Added

- The first thing.

[Unreleased]: https://github.com/smk762/argus-handbook/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/smk762/argus-handbook/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/smk762/argus-handbook/releases/tag/v0.1.0
`;

// A container that mounts only web/ (CLAUDE.md, Commands) has no .github to read; CI always has it.
describe.skipIf(!existsSync(SCRIPT) && process.env.GITHUB_ACTIONS !== "true")("release notes from CHANGELOG.md", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "handbook-release-"));
    writeFileSync(join(dir, "CHANGELOG.md"), CHANGELOG);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const notes = (version: string) => spawnSync("sh", [SCRIPT, version, join(dir, "CHANGELOG.md")], { encoding: "utf8" });

  it("prints the version's section, without its heading or the next version's", () => {
    expect(notes("0.2.0")).toMatchObject({ status: 0, stdout: "### Added\n\n- A second thing.\n\n### Fixed\n\n- A fix.\n" });
    expect(notes("0.1.0")).toMatchObject({ status: 0, stdout: "### Added\n\n- The first thing.\n" });
  });

  it("fails when the version has no section, or an empty one", () => {
    // 0.2 is a prefix of a version that has one; 0.2.0-rc1 has a heading and nothing under it.
    for (const version of ["0.3.0", "0.2", "0.2.0-rc1"]) {
      const { status, stdout, stderr } = notes(version);
      expect(status, version).toBe(1);
      expect(stdout, version).toBe("");
      expect(stderr, version).toContain(`has no section for ${version}`);
    }
  });

  it("never prints the unreleased entries for a version", () => {
    expect(notes("0.2.0").stdout).not.toContain("Not released yet");
  });

  // Audit pack-argus-handbook-bb9e1d2c2c: trailing Keep a Changelog link definitions must not leak into the last version's notes.
  it("excludes trailing link-reference definitions from the last version's notes", () => {
    const res = notes("0.1.0");
    expect(res.status).toBe(0);
    expect(res.stdout).toBe("### Added\n\n- The first thing.\n");
    expect(res.stdout).not.toContain("[0.1.0]:");
  });

  it("gives contents: write to the github-release job only, and runs this script there", () => {
    const workflow = readFileSync(RELEASE, "utf8");
    const [top, release] = workflow.split("\n  github-release:\n");
    expect(top).toContain("\npermissions:\n  contents: read\n");
    expect(top).not.toContain(": write");
    expect(release).toContain("    permissions:\n      contents: write\n");
    expect(release).toContain("sh .github/scripts/release-notes.sh");
    expect(workflow.match(/persist-credentials: false/g)).toHaveLength(workflow.match(/uses: actions\/checkout@/g)!.length);
  });
});
