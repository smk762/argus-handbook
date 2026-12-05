// The file a request path names under a served directory, for the local static
// server in check-overflow.mjs. Kept apart from that script so a test can load
// it without Playwright.

import path from "node:path";

/**
 * `urlPath` (query dropped, percent-decoded) joined onto `root`, or null when
 * the result leaves `root`. Containment is checked with path.relative, not a
 * string prefix: with root `/x/out`, `/../out-old/a` resolves to `/x/out-old/a`,
 * which starts with `/x/out` but is a sibling, not inside it.
 * @param {string} root an absolute directory
 * @param {string} urlPath
 * @returns {string | null}
 */
export function servedPath(root, urlPath) {
  let clean;
  try {
    clean = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null; // malformed percent-encoding
  }
  const file = path.join(root, clean);
  const rel = path.relative(root, file);
  if (rel === "..") return null;
  if (rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
  return file;
}
