// Every check INVARIANTS.md cites exists (ADR-0010): the test files and test names, scripts, workflows, jobs and
// Bombadil properties. A renamed or deleted check otherwise leaves a row that claims a rule is enforced.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = join(__dirname, "..", "..");
const ROOT = join(WEB, "..");
const read = (path: string) => readFileSync(path, "utf8");

const testFiles = new Map<string, string[]>();
for (const entry of readdirSync(join(WEB, "src"), { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && /\.test\.tsx?$/.test(entry.name)) {
    testFiles.set(entry.name, [...(testFiles.get(entry.name) ?? []), join(entry.parentPath, entry.name)]);
  }
}

function resolveTestFile(name: string, files = testFiles): string | undefined {
  if (name.includes("/")) return join(WEB, "src", name);
  const matches = files.get(basename(name)) ?? [];
  return matches.length === 1 ? matches[0] : undefined;
}

/** The path a backticked citation names, ignoring trailing arguments, or undefined if it isn't a file. */
function cited(raw: string): string | "ambiguous" | undefined {
  const name = raw.trim().split(/\s+/)[0] ?? "";
  if (!name || name.includes("..")) return undefined;
  if (/\.test\.tsx?$/.test(name)) {
    if (name.includes("/")) return resolveTestFile(name) ?? join(WEB, "src", name);
    const matches = testFiles.get(basename(name)) ?? [];
    if (matches.length > 1) return "ambiguous";
    return matches[0] ?? join(WEB, "src", name);
  }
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

/** The names a TypeScript module exports: declarations and `export { a, b as c }` lists. A comment or string exports nothing. */
function exportedNames(source: string): string[] {
  const names: string[] = [];
  for (const node of ts.createSourceFile("spec.ts", source, ts.ScriptTarget.Latest).statements) {
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      names.push(...node.exportClause.elements.map((element) => element.name.text));
    } else if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(node)) names.push(...node.declarationList.declarations.flatMap(({ name }) => (ts.isIdentifier(name) ? [name.text] : [])));
      else if (ts.isFunctionDeclaration(node) && node.name) names.push(node.name.text);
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
      if (path === "ambiguous") {
        found.push(`ambiguous test file ${code}`);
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
    const names = cells().filter((cell) => cell.startsWith("Bombadil")).flatMap((cell) => [...cell.split("(")[0].matchAll(/`(\w+)`/g)]);
    expect(names.length).toBeGreaterThan(5);
    const exported = exportedNames(spec);
    for (const [, name] of names) expect(exported, name).toContain(name);
  });

  // Audit pack-argus-handbook-38b8a0c566: a name that is only in a comment, a string or another name is no property.
  it("counts only what the spec exports as a Bombadil property", () => {
    const source = [
      "// export const inComment = always(() => true);",
      "/* export const inBlock = 1; */",
      'const text = "export const inString = 1";',
      "const notExported = 1;",
      "export const real = 1, second = 2;",
      "export function action() {}",
      'export { a, b as renamed } from "x";',
    ].join("\n");
    expect(exportedNames(source)).toEqual(["real", "second", "action", "a", "renamed"]);
  });

  it("does not resolve an ambiguous test basename", () => {
    const files = new Map([
      ["shared.test.ts", [join(WEB, "src", "one", "shared.test.ts"), join(WEB, "src", "two", "shared.test.ts")]],
    ]);
    expect(resolveTestFile("shared.test.ts", files)).toBeUndefined();
    expect(resolveTestFile("one/shared.test.ts", files)).toBe(join(WEB, "src", "one", "shared.test.ts"));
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
    expect(exportedNames("// staysOnTheBuild\nexport const other = 1;\n")).not.toContain("staysOnTheBuild");
    expect(exportedNames("export {\n  staysOnTheBuild,\n} from './x';\n")).toContain("staysOnTheBuild");
  });
});
