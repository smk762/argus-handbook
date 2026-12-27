// Every check INVARIANTS.md cites exists (ADR-0010): the test files and test names, scripts, workflows, jobs and
// Bombadil properties. A renamed or deleted check otherwise leaves a row that claims a rule is enforced.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

const WEB = join(__dirname, "..", "..");
const ROOT = join(WEB, "..");
const read = (path: string) => readFileSync(path, "utf8");

const testFiles = new Map(
  readdirSync(join(WEB, "src"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.test\.tsx?$/.test(entry.name))
    .map((entry) => [entry.name, join(entry.parentPath, entry.name)]),
);

/** The file a backticked name refers to, or undefined if the name isn't a file. */
function cited(name: string): string | undefined {
  if (/\.test\.tsx?$/.test(name)) return testFiles.get(basename(name)) ?? join(WEB, "src", name);
  if (/\.yml$/.test(name)) return join(ROOT, ".github", "workflows", name);
  if (/^(web\/)?scripts\/\S+\.mjs$/.test(name)) return join(WEB, name.replace(/^web\//, ""));
  return undefined;
}

/** What is wrong with the checks a table cell cites, as readable lines. */
function problems(cell: string): string[] {
  const found: string[] = [];
  const scripts = JSON.parse(read(join(WEB, "package.json"))).scripts as Record<string, string>;
  let file: string | undefined;
  for (const [, code, job, title] of cell.matchAll(/(?<!job )`([^`]+)`|job `([^`]+)`|"([^"]+)"/g)) {
    if (code) {
      const run = /^npm (?:run )?([\w:-]+)$/.exec(code)?.[1];
      if (run && !scripts[run]) found.push(`no npm script ${run}`);
      const path = cited(code);
      if (!path) {
        file = undefined;
        continue;
      }
      file = path;
      if (!existsSync(path)) found.push(`no file ${code}`);
    } else if (job) {
      if (!file?.endsWith(".yml") || !existsSync(file) || !read(file).includes(`\n  ${job}:\n`)) found.push(`no job ${job}`);
    } else if (title && file && existsSync(file) && !read(file).replaceAll('\\"', '"').includes(title)) {
      found.push(`${basename(file)} has no "${title}"`);
    }
  }
  return found;
}

const INVARIANTS = join(ROOT, "INVARIANTS.md");

/** The last column of every table row. */
const cells = () =>
  read(INVARIANTS)
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| Never"))
    .map((line) => line.split(" | ").at(-1)!.replace(/ \|$/, ""));

// Skipped where only web/ is there (CLAUDE.md's docker run), never on GitHub Actions.
describe.skipIf(!existsSync(INVARIANTS) && process.env.GITHUB_ACTIONS !== "true")("INVARIANTS.md", () => {
  it("cites only checks that exist", () => {
    const all = cells();
    expect(all.length).toBeGreaterThan(20);
    expect(all.flatMap(problems)).toEqual([]);
  });

  it("cites only Bombadil properties that the spec exports", () => {
    const spec = read(join(WEB, "bombadil", "spec.ts"));
    const names = cells().filter((cell) => cell.startsWith("Bombadil")).flatMap((cell) => [...cell.split("(")[0].matchAll(/`(\w+)`/g)]);
    expect(names.length).toBeGreaterThan(5);
    for (const [, name] of names) expect(spec, name).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it("reports a missing file, test name, job and script", () => {
    expect(problems('`gone.test.ts` "x"')).toEqual(["no file gone.test.ts"]);
    expect(problems('`invariants.test.ts` "no such' + ' test name"')).toHaveLength(1);
    expect(problems("`ci.yml` job `no-such-job`")).toEqual(["no job no-such-job"]);
    expect(problems("`npm run no:such`")).toEqual(["no npm script no:such"]);
  });

  it("does not carry a file citation past an unknown backticked name", () => {
    expect(problems('`ci.yml` `Bombadil` "not a title in ci.yml"')).toEqual([]);
    expect(problems("`ci.yml` `Bombadil` job `check`")).toEqual(["no job check"]);
  });
});
