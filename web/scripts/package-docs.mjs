#!/usr/bin/env node
// The Packages section (/packages, from argus-studio#170): each package's own docs,
// imported from its repo at the HEAD of its `dev` branch and committed here, so
// a build needs no network. Ported from argus-cull's curator import
// (cull#63, web/scripts/curator-docs.mjs) and generalised to every package.
//
//   node scripts/package-docs.mjs --pull [<short> ...]   network: import at each dev HEAD (npm run docs:pull)
//   node scripts/package-docs.mjs --check                 offline: the committed copies match the record (npm run docs:check)
//
// The record is schema/docs.json: per package, the dev commit and the version at
// it, the pages (file, route slug, title) and a sha256 of every file written.
// Docs land in src/content/packages/<short>/ and the images they reference in
// public/package-docs/<short>/. Never hand-edit either: fix the doc upstream in
// the package's dev branch and pull again.
//
// Every fetched file goes through the opsec gate (argus-cortex's npm package) before
// anything is written. It fails closed: one hit in any package writes nothing,
// and it is fixed in that package, never redacted here. The write itself is
// all or nothing too (writeAll): staged, swapped in, rolled back on any error.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";


import { denylistFromEnv, imageOpsecFindings, opsecFindings } from "./opsec.mjs";
import { ADR_DIR, adrFiles, adrOf, BRANCH, isAdrFile, PACKAGES, releaseOf, repoImages, slugOf, titleOf, versionFrom } from "./package-docs-lib.mjs";

// The Next app's root (web/): every recorded path is relative to it.
const frontend = dirname(dirname(fileURLToPath(import.meta.url)));
export const RECORD_PATH = join(frontend, "schema", "docs.json");
export const contentDir = (short) => join(frontend, "src", "content", "packages", short);
export const imagesDir = (short) => join(frontend, "public", "package-docs", short);

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const rel = (path) => path.slice(frontend.length + 1);

/** The package version at `commit`, counting releases tagged on a merge into `main` (see releaseOf). */
export function versionAt(git, commit) {
  const lines = git("tag", "--list", "v[0-9]*", "--sort=-v:refname", "--format=%(refname:short) %(*objectname) %(objectname)").toString().trim().split("\n").filter(Boolean);
  const tags = lines.map((line) => {
    const [tag, peeled, object] = line.split(" ");
    const at = peeled || object; // an annotated tag peels to its commit
    const parents = git("rev-list", "--parents", "-n", "1", at).toString().trim().split(" ").slice(1);
    return { tag, commit: at, released: parents.length > 1 ? [at, parents[1]] : [at] };
  });
  const isAncestor = (c) => {
    try {
      git("merge-base", "--is-ancestor", c, commit);
      return true;
    } catch (error) {
      // git merge-base --is-ancestor exits 1 only when `c` is not an ancestor; any other error must surface.
      if (error && typeof error === "object" && "status" in error && error.status === 1) return false;
      throw error;
    }
  };
  const found = releaseOf(tags, isAncestor);
  if (!found) throw new Error(`no v* release tag behind ${commit}`);
  const distance = Number(git("rev-list", "--count", `${found.base}..${commit}`).toString().trim());
  return versionFrom(found.tag, distance, git("rev-parse", "--short", commit).toString().trim());
}

/**
 * Reads a regular file blob at `commit:path`, refusing symlinks (120000) and any other non-file entry.
 * Throws a clear error if `path` is absent or not a regular file.
 */
export function readBlob(git, commit, path) {
  const entry = git("ls-tree", "-z", commit, "--", path).toString().split("\0").find(Boolean);
  if (!entry) throw new Error(`${path} is not in ${commit.slice(0, 9)}`);
  const mode = entry.split(" ")[0];
  if (mode !== "100644" && mode !== "100755") {
    throw new Error(`refusing non-file entry (mode ${mode}) at ${path}`);
  }
  return git("show", `${commit}:${path}`);
}

/**
 * Reads a package's allowlisted docs, ADRs, held files and referenced images at `commit`.
 * Collects every missing or non-file doc/image with package and file context instead of aborting on the first one.
 */
export function readPackageFiles(pkg, commit, git) {
  const show = (path) => readBlob(git, commit, path);
  // The allowlist, then the ADRs the commit has (the index and the numbered records, see adrFiles).
  // `-z` keeps a non-ASCII name unquoted. Without it, core.quotePath wraps the path and adrFiles misses it.
  const listed = git("ls-tree", "-z", "--name-only", commit, "--", `${ADR_DIR}/`).toString().split("\0").filter(Boolean);
  const adrs = adrFiles(listed);
  if (adrs.length === 0 && listed.some((path) => isAdrFile(path))) console.log(`${pkg.repo}: ${ADR_DIR}/ has records but no README.md index, so none are imported`);
  const docs = {};
  const problems = [];
  for (const path of [...pkg.docs, ...adrs]) {
    try {
      docs[path] = show(path).toString();
    } catch (error) {
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      problems.push(`${pkg.repo} ${path}: ${reason}`);
    }
  }
  const held = readHeld(pkg, show);
  const images = {};
  for (const [docPath, text] of Object.entries(docs)) {
    for (const at of repoImages(pkg, docPath, text)) {
      if (at in images) continue;
      try {
        images[at] = show(at);
      } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
        problems.push(`${pkg.repo} ${at} (referenced from ${docPath}): ${reason}`);
      }
    }
  }
  return { docs, held, images, problems };
}

async function fetchPackage(pkg) {
  const work = await mkdtemp(join(tmpdir(), `package-docs-${pkg.short}-`));
  try {
    const git = (...args) => execFileSync("git", ["-C", work, ...args], { maxBuffer: 64 << 20 });
    execFileSync("git", ["clone", "--quiet", "--filter=blob:none", "--no-checkout", "--branch", BRANCH, `https://github.com/${pkg.repo}.git`, work], {
      stdio: "inherit",
    });
    const commit = git("rev-parse", "HEAD").toString().trim();
    const version = versionAt(git, commit);
    const { docs, held, images, problems } = readPackageFiles(pkg, commit, git);
    return { commit, version, docs, held, images, problems };
  } finally {
    // maxRetries: git may still be writing in .git (auto maintenance) as the clone is removed (ENOTEMPTY).
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

async function pull(shorts) {
  const unknown = shorts.filter((short) => !PACKAGES.some((pkg) => pkg.short === short));
  if (unknown.length > 0) throw new Error(`unknown package ${unknown.join(", ")}; one of ${PACKAGES.map((pkg) => pkg.short).join(", ")}`);
  const chosen = shorts.length > 0 ? PACKAGES.filter((pkg) => shorts.includes(pkg.short)) : PACKAGES;
  const record = await readRecord();
  const denylist = denylistFromEnv();

  const fetched = new Map();
  const fetchProblems = [];
  for (const pkg of chosen) {
    const result = await fetchPackage(pkg);
    fetchProblems.push(...result.problems);
    fetched.set(pkg, result);
  }
  if (fetchProblems.length > 0) {
    throw new Error(`missing or invalid package doc entries; nothing was written:\n  ${fetchProblems.join("\n  ")}`);
  }

  // Gate everything first, so one refusal anywhere writes nothing.
  const refusals = [];
  for (const [pkg, { docs, images }] of fetched) {
    for (const [path, text] of Object.entries(docs)) {
      for (const hit of opsecFindings(text, denylist)) refusals.push(`${pkg.repo} ${path}:${hit.line}: ${hit.rule}`);
    }
    for (const [path, data] of Object.entries(images)) {
      for (const hit of imageOpsecFindings(path, data, denylist)) refusals.push(`${pkg.repo} ${path} (image text, line ${hit.line}): ${hit.rule}`);
    }
  }
  for (const [pkg, { held }] of fetched) {
    for (const [path, text] of Object.entries(held)) {
      const hits = opsecFindings(text, denylist);
      if (hits.length === 0) console.log(`${pkg.repo} ${path} now passes the opsec gate: move it from \`held\` to \`docs\` in scripts/package-docs.mjs and pull again`);
      else console.log(`${pkg.repo} ${path} is still held: ${hits.map((hit) => `line ${hit.line} ${hit.rule}`).join(", ")}`);
    }
  }
  if (refusals.length > 0) {
    throw new Error(
      `opsec gate refused the import; nothing was written. Fix each in the package's dev branch (never here), or leave the file off its allowlist:\n  ${refusals.join("\n  ")}`,
    );
  }

  // Plan every write first (paths, hashes, the record's entries), then write it all or nothing.
  const dirs = new Map();
  for (const [pkg, { commit, version, docs, images }] of fetched) {
    const files = {};
    for (const [dir, entries] of [
      [contentDir(pkg.short), docs],
      [imagesDir(pkg.short), images],
    ]) {
      dirs.set(dir, entries);
      for (const [path, data] of Object.entries(entries)) files[rel(insideDir(dir, path))] = sha256(data);
    }
    record.packages[pkg.short] = {
      package: pkg.package,
      repo: pkg.repo,
      branch: BRANCH,
      commit,
      version,
      pages: Object.keys(docs).map((file) => pageRecord(pkg, file, docs[file])),
      held: pkg.held ?? [],
      files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))),
    };
  }
  // Nav order, whatever order the packages were pulled in.
  record.packages = Object.fromEntries(PACKAGES.filter((pkg) => record.packages[pkg.short]).map((pkg) => [pkg.short, record.packages[pkg.short]]));
  await writeAll(dirs, RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`);
  for (const pkg of fetched.keys()) {
    const entry = record.packages[pkg.short];
    console.log(`${pkg.package}: ${Object.keys(entry.files).length} files at ${entry.commit.slice(0, 9)} (${entry.version})`);
  }
}

/** `path` joined onto `dir`, refused if it would land outside it. */
function insideDir(dir, path) {
  const out = join(dir, path);
  const within = relative(dir, out);
  if (within === "" || within.startsWith("..") || isAbsolute(within)) throw new Error(`${path} would be written outside ${dir}; nothing was written`);
  return out;
}

const exists = (path) => stat(path).then(() => true, () => false);

/**
 * The text of each held file. Held files are informational, so a path that is
 * not in this commit is logged and skipped instead of aborting the pull.
 * @param {{ repo: string, held?: string[] }} pkg
 * @param {(path: string) => { toString(): string }} show
 */
export function readHeld(pkg, show) {
  const held = {};
  for (const path of pkg.held ?? []) {
    try {
      held[path] = show(path).toString();
    } catch (error) {
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      console.log(`${pkg.repo} ${path} is listed as held but is not in this commit (${reason})`);
    }
  }
  return held;
}

/**
 * Replaces each directory in `dirs` (dir -> {path: data}) with exactly those files, then writes the
 * record, all or nothing. Every directory is built in a staging copy beside it first; only once all
 * are written are they swapped in, the old ones kept aside until the record is in place. An error at
 * any step puts back what was there and removes the staging, so the docs and the record never part.
 */
export async function writeAll(dirs, recordPath, recordText) {
  const stamp = `${process.pid}-${Date.now()}`;
  const steps = [...dirs].map(([dir, entries]) => ({ dir, entries, staging: `${dir}.staging-${stamp}`, backup: `${dir}.old-${stamp}`, backedUp: false, swapped: false }));
  const recordTmp = `${recordPath}.tmp-${stamp}`;
  try {
    for (const step of steps) {
      for (const [path, data] of Object.entries(step.entries)) {
        insideDir(step.dir, path);
        const out = insideDir(step.staging, path);
        await mkdir(dirname(out), { recursive: true });
        await writeFile(out, data);
      }
    }
    await writeFile(recordTmp, recordText);
    for (const step of steps) {
      if (await exists(step.dir)) {
        await rename(step.dir, step.backup);
        step.backedUp = true;
      }
      if (Object.keys(step.entries).length > 0) {
        await mkdir(dirname(step.dir), { recursive: true });
        await rename(step.staging, step.dir);
        step.swapped = true;
      }
    }
    await rename(recordTmp, recordPath);
  } catch (error) {
    // One restore step failing must not abandon the others or replace the error
    // that started the rollback. Each step is attempted; the original error is rethrown.
    const rollback = async (fn) => {
      try {
        await fn();
      } catch (rollbackError) {
        if (error instanceof Error && error.cause === undefined) error.cause = rollbackError;
      }
    };
    for (const step of [...steps].reverse()) {
      if (step.swapped) await rollback(() => rm(step.dir, { recursive: true, force: true }));
      if (step.backedUp) await rollback(() => rename(step.backup, step.dir));
      await rollback(() => rm(step.staging, { recursive: true, force: true }));
    }
    await rollback(() => rm(recordTmp, { force: true }));
    throw error;
  }
  for (const step of steps) await rm(step.backup, { recursive: true, force: true });
}

/** A page's entry in the record: its file, route and title, and an ADR's front matter. */
function pageRecord(pkg, file, text) {
  const adr = adrOf(file, text);
  return { file, slug: slugOf(file), title: titleOf(pkg, file, text), ...(adr ? { adr } : {}) };
}

const COMMENT =
  "Where /packages comes from (argus-studio#170): each package's dev branch at one commit. `npm run docs:pull` writes the docs to src/content/packages/<short>/ and their images to public/package-docs/<short>/, with a sha256 per file here; `npm run docs:check` holds the committed copies to this record offline, and .github/workflows/docs-drift.yml flags a dev branch that moved on. Never hand-edit the imported files.";

async function readRecord() {
  const record = JSON.parse(await readFile(RECORD_PATH, "utf8").catch(() => "{}"));
  return { $comment: COMMENT, packages: record.packages ?? {} };
}

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

/** Every disagreement between the committed copies and the record. Reads no network. */
export async function check(record, denylist = denylistFromEnv()) {
  const problems = [];
  const pullHint = (short) => `; run \`npm run docs:pull -- ${short}\``;
  const recorded = Object.keys(record.packages ?? {});
  const expected = PACKAGES.map((pkg) => pkg.short);
  if (recorded.join() !== expected.join()) problems.push(`the record lists ${recorded.join(", ") || "nothing"}, the registry ${expected.join(", ")}`);
  const known = new Set(recorded);
  for (const short of await readdir(join(frontend, "src", "content", "packages")).catch(() => [])) {
    if (!known.has(short)) problems.push(`src/content/packages/${short} is not in the record`);
  }
  for (const short of await readdir(join(frontend, "public", "package-docs")).catch(() => [])) {
    if (!known.has(short)) problems.push(`public/package-docs/${short} is not in the record`);
  }

  for (const pkg of PACKAGES) {
    const entry = record.packages?.[pkg.short];
    if (!entry) continue;
    for (const key of ["package", "repo"]) if (entry[key] !== pkg[key]) problems.push(`${pkg.short}: the record's ${key} is ${entry[key]}, the registry's ${pkg[key]}`);
    if (entry.branch !== BRANCH) problems.push(`${pkg.short}: recorded from ${entry.branch}, not ${BRANCH}`);
    if (!/^[0-9a-f]{40}$/.test(entry.commit ?? "")) problems.push(`${pkg.short}: the record's commit ${entry.commit} is not a full sha`);
    if (!entry.version) problems.push(`${pkg.short}: the record has no version`);
    const pages = (entry.pages ?? []).map((page) => page.file);
    if ((entry.held ?? []).join() !== (pkg.held ?? []).join()) problems.push(`${pkg.short}: the record's held files are not the registry's${pullHint(pkg.short)}`);
    // The allowlist, then the ADRs as adrFiles orders them (which ones exist upstream is the pull's to say).
    const expectedPages = [...pkg.docs, ...adrFiles(pages.filter((file) => isAdrFile(file)))];
    if (pages.join() !== expectedPages.join()) {
      problems.push(`${pkg.short}: the record's pages (${pages.join(", ")}) are not the allowlist and its ADRs (${expectedPages.join(", ")})${pullHint(pkg.short)}`);
    }

    const listed = entry.files ?? {};
    const onDisk = [...(await listFiles(contentDir(pkg.short))), ...(await listFiles(imagesDir(pkg.short)))];
    for (const file of onDisk) if (!(rel(file) in listed)) problems.push(`${rel(file)} is not in the record`);
    for (const [path, hash] of Object.entries(listed)) {
      const data = await readFile(join(frontend, path)).catch(() => null);
      if (data === null) problems.push(`${path} is in the record but missing${pullHint(pkg.short)}`);
      else if (sha256(data) !== hash) problems.push(`${path} does not match its sha256 in the record (hand-edited?)${pullHint(pkg.short)}`);
      if (data !== null && path.startsWith(rel(imagesDir(pkg.short)) + "/")) {
        for (const hit of imageOpsecFindings(path, data, denylist)) problems.push(`${path} (image text, line ${hit.line}): opsec: ${hit.rule}`);
      }
    }
    for (const page of entry.pages ?? []) {
      const path = rel(join(contentDir(pkg.short), page.file));
      if (!(path in listed)) {
        problems.push(`${path} is on the allowlist but not in the record${pullHint(pkg.short)}`);
        continue;
      }
      const text = await readFile(join(frontend, path), "utf8").catch(() => "");
      if (page.slug !== slugOf(page.file)) problems.push(`${path}: the record's slug ${page.slug} should be ${slugOf(page.file)}`);
      if (page.title !== titleOf(pkg, page.file, text)) problems.push(`${path}: the record's title ${JSON.stringify(page.title)} is not the file's`);
      if (JSON.stringify(page) !== JSON.stringify(pageRecord(pkg, page.file, text))) problems.push(`${path}: the record's entry is not the file's (front matter changed?)${pullHint(pkg.short)}`);
      for (const hit of opsecFindings(text, denylist)) problems.push(`${path}:${hit.line}: opsec: ${hit.rule}`);
    }
  }
  return problems;
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--pull") {
    await pull(args.slice(1));
    return;
  }
  if (args[0] === "--check") {
    const record = await readRecord();
    const problems = await check(record);
    if (problems.length > 0) {
      console.error(`package docs check failed:\n- ${problems.join("\n- ")}`);
      process.exit(1);
    }
    const files = Object.values(record.packages).reduce((n, entry) => n + Object.keys(entry.files).length, 0);
    console.log(`package docs ok: ${Object.keys(record.packages).length} packages, ${files} files, opsec clean`);
    return;
  }
  console.error("usage: package-docs.mjs --pull [<short> ...] | --check");
  process.exit(2);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
