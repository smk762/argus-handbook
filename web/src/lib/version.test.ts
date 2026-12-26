// A release bumps the version in three places (CLAUDE.md "Deploy and release"); release.yml compares only the first to the tag.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

const json = (name: string) => JSON.parse(readFileSync(join(__dirname, "..", "..", name), "utf8"));

it("has one version in package.json and both root fields of package-lock.json", () => {
  const { version } = json("package.json");
  const lock = json("package-lock.json");
  expect(version).toMatch(/^\d+\.\d+\.\d+/);
  expect({ root: lock.version, package: lock.packages[""].version }).toEqual({ root: version, package: version });
});
