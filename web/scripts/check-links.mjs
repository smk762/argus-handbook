// External link check for the handbook's own pages (ported from argus-studio#172).
//
// Collects every http(s) URL in the page sources (src/app/**/*.mdx|tsx, src/components
// and the service registry in src/content/), fetches each one following redirects, and
// fails if any final response is not 2xx. Run on a schedule by
// .github/workflows/docs-links.yml, not on every PR, so CI never depends on a
// third party's uptime.
//
//   node scripts/check-links.mjs [--list]   (npm run docs:links)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// fileURLToPath, not URL.pathname: that stays percent-encoded (`%20`), so a checkout path with a space would not exist.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCES = [join(ROOT, "src/app"), join(ROOT, "src/components"), join(ROOT, "src/content"), join(ROOT, "src/lib")];
// The imported package docs (src/content/packages) are left out: each package
// owns its links, so this stays about the handbook's own pages.
const SKIP = new Set([join(ROOT, "src/content/packages")]);
// `)` is allowed inside a URL (`https://en.wikipedia.org/wiki/Foo_(bar)`); urlsIn
// trims a closing paren only when it is unbalanced, as a markdown link's is.
const URL_RE = /https?:\/\/[^\s"'`<>\]]+/g;

function walk(dir) {
  if (SKIP.has(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(mdx|ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
  });
}

// Docs show example URLs too (`http://localhost:8188`, `http://nudenet:8080`,
// `http://host.docker.internal:11434/v1`). Only a dotted public hostname is a link.
function isPublic(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return host.includes(".") && host !== "host.docker.internal" && !/^[\d.]+$/.test(host);
}

/**
 * A matched URL without the punctuation after it: trailing `.,;:`, markdown emphasis or a strike (`*`, `_`, `~`),
 * a JSX brace (`}`) or an escape's backslash, and any `)` it has no `(` for.
 */
function trimUrl(raw) {
  let url = raw;
  for (;;) {
    url = url.replace(/[.,;:*_~}\\]+$/, "");
    if (!url.endsWith(")") || url.split("(").length >= url.split(")").length) return url;
    url = url.slice(0, -1);
  }
}

/** Every public external URL in `text`, in order, repeats kept. */
export function urlsIn(text) {
  return [...text.matchAll(URL_RE)]
    .map((m) => trimUrl(m[0]))
    .filter((url) => !url.includes("${") && isPublic(url)); // not a template literal, nor an example URL (localhost, a compose service name)
}

function collect() {
  const urls = new Map();
  for (const file of SOURCES.flatMap(walk)) {
    for (const url of urlsIn(readFileSync(file, "utf8"))) if (!urls.has(url)) urls.set(url, file.slice(ROOT.length));
  }
  return urls;
}

async function check(url) {
  const ua = { "user-agent": "argus-handbook-link-check (+https://github.com/smk762/argus-handbook)" };
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { redirect: "follow", headers: ua, signal: AbortSignal.timeout(20_000) });
      await res.body?.cancel();
      if (res.ok) return null;
      last = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  return last;
}

async function main() {
  const urls = collect();
  if (process.argv.includes("--list")) {
    for (const url of urls.keys()) console.log(url);
    process.exit(0);
  }

  const queue = [...urls.keys()];
  const failures = [];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let url = queue.shift(); url; url = queue.shift()) {
        const problem = await check(url);
        if (problem) failures.push({ url, problem, file: urls.get(url) });
      }
    }),
  );

  console.log(`checked ${urls.size} external links`);
  for (const f of failures) console.log(`BROKEN ${f.url}  (${f.problem})  in ${f.file}`);
  process.exit(failures.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
