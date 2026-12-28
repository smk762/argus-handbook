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

/** The path a backticked citation names, ignoring trailing arguments, or undefined if it isn't a file. */
function cited(raw: string): string | undefined {
  const name = raw.trim().split(/\s+/)[0] ?? "";
  if (!name || name.includes("..")) return undefined;
  if (/\.test\.tsx?$/.test(name)) return testFiles.get(basename(name)) ?? join(WEB, "src", name);
  if (/\.ya?ml$/.test(name) && !name.includes("/")) return join(ROOT, ".github", "workflows", name);
  if (/^(?:web\/)?scripts\/[^/\s]+\.mjs$/.test(name)) return join(WEB, name.replace(/^web\//, ""));
  if (/^(?:web\/)?vendor\/.+\.mjs$/.test(name)) return join(WEB, name.replace(/^web\//, ""));
  if (name === "bombadil/spec.ts" || name === "web/bombadil/spec.ts") return join(WEB, "bombadil", "spec.ts");
  if (/^(?:[\w.-]+\/)*[\w.-]+\.[A-Za-z0-9]+$/.test(name)) {
    if (name.startsWith("web/")) return join(ROOT, name);
    const rootPath = join(ROOT, name);
    if (existsSync(rootPath) || name.includes("/")) return rootPath;
    const webPath = join(WEB, name);
    if (existsSync(webPath)) return webPath;
    if (/\.(?:md|json|mjs|cjs|js|ts|tsx|yml|yaml)$/.test(name)) return rootPath;
  }
  return undefined;
}

/** Job ids under a workflow's `jobs:` key, not trigger names or other two-space keys. */
function workflowJobs(text: string): Set<string> {
  const block = text.split(/^jobs:\s*$/m)[1] ?? "";
  return new Set([...block.matchAll(/^ {2}([A-Za-z_][\w-]*):\s*$/gm)].map((match) => match[1]));
}

/** Names the Bombadil spec exports, including a re-export list. */
function exportedNames(spec: string): Set<string> {
  const names = new Set<string>();
  for (const match of spec.matchAll(/^export\s+(?:async\s+)?(?:const|function|class|let|var)\s+(\w+)/gm)) names.add(match[1]);
  for (const match of spec.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const part of match[1].split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  }
  return names;
}

/** What is wrong with the checks a table cell cites, as readable lines. */
function problems(cell: string): string[] {
  const found: string[] = [];
  const scripts = JSON.parse(read(join(WEB, "package.json"))).scripts as Record<string, string>;
  let file: string | undefined;
  for (const [, code, job, title] of cell.matchAll(/(?<!jobs? )`([^`]+)`|jobs? `([^`]+)`|"([^"]+)"/g)) {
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
      if (!file?.endsWith(".yml") || !existsSync(file) || !workflowJobs(read(file)).has(job)) found.push(`no job ${job}`);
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
    const exported = exportedNames(spec);
    const names = cells().filter((cell) => cell.startsWith("Bombadil")).flatMap((cell) => [...cell.split("(")[0].matchAll(/`(\w+)`/g)]);
    expect(names.length).toBeGreaterThan(5);
    for (const [, name] of names) expect(exported.has(name), name).toBe(true);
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

  it("checks a script cited with arguments, a vendored script, the Bombadil spec and a root file", () => {
    expect(problems("`scripts/gone.mjs --check`")).toEqual(["no file scripts/gone.mjs --check"]);
    expect(problems("`vendor/dh/gone.mjs --check`")).toEqual(["no file vendor/dh/gone.mjs --check"]);
    expect(problems("`web/bombadil/gone.ts`")).toEqual(["no file web/bombadil/gone.ts"]);
    expect(problems("`no-such-root.md`")).toEqual(["no file no-such-root.md"]);
    expect(problems("`scripts/package-docs.mjs --check`")).toEqual([]);
    expect(problems("`vendor/dh/sync-shared.mjs --check`")).toEqual([]);
    expect(problems("`web/bombadil/spec.ts`")).toEqual([]);
    expect(problems("`CHANGELOG.md`")).toEqual([]);
  });

  it("treats jobs as a job citation and does not accept a trigger key as a job", () => {
    expect(problems("`ci.yml` jobs `no-such-job`")).toEqual(["no job no-such-job"]);
    expect(problems("`ci.yml` job `push`")).toEqual(["no job push"]);
    expect(problems("`ci.yml` job `check`")).toEqual([]);
  });

  it("does not treat a name that the Bombadil spec only mentions as an export", () => {
    expect(exportedNames("// staysOnTheBuild\nexport const other = 1;\n").has("staysOnTheBuild")).toBe(false);
    expect(exportedNames("export {\n  staysOnTheBuild,\n} from './x';\n").has("staysOnTheBuild")).toBe(true);
  });
});
