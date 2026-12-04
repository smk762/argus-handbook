// The opsec gate for published docs (epic argus-studio#169, Approach 6): the
// one set of rules. src/lib/docsOpsec.ts re-exports it for the vitest gate over
// the handbook's own pages, and scripts/package-docs.mjs runs it over every package
// doc it imports, before it writes anything. imageOpsecFindings runs the same
// rules over the text an imported image carries (SVG source, EXIF/XMP/comments).
//
// It refuses, never redacts: a docs page that names a private or link-local
// address, a home-directory or server path, an email address, or a term on the
// private denylist fails, and the author swaps in a placeholder (`<GPU_HOST>`,
// `<LAN_HOST>`, `<AGENT_HOST>`) or a container path. For an imported package
// doc, that fix happens in the package's repo, never in the handbook's copy.
//
// Loopback (`localhost`, `127.0.0.1`) and documentation ranges are fine: they
// name nothing real. The denylist is never committed; CI passes it in through
// the `DOCS_OPSEC_DENYLIST` secret (comma or newline separated).

/** @typedef {"private-ip" | "link-local" | "home-path" | "server-path" | "email" | "denylist"} OpsecRule */
/** @typedef {{ rule: OpsecRule, match: string, line: number }} OpsecFinding */

import { inflateSync } from "node:zlib";

const IPV4 = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;

/** @returns {OpsecRule | null} */
function ipv4Rule(a, b) {
  if (a === 10) return "private-ip";
  if (a === 172 && b >= 16 && b <= 31) return "private-ip";
  if (a === 192 && b === 168) return "private-ip";
  if (a === 100 && b >= 64 && b <= 127) return "private-ip"; // CGNAT / tailnets
  if (a === 169 && b === 254) return "link-local";
  return null;
}

/** @type {{ rule: OpsecRule, re: RegExp }[]} */
const PATTERNS = [
  // IPv6 unique-local and link-local, written with at least one more group.
  { rule: "private-ip", re: /\bf[cd][0-9a-f]{2}:[0-9a-f:]*:[0-9a-f]+\b/gi },
  { rule: "link-local", re: /\bfe80:[0-9a-f:]*\b/gi },
  // A real user's home directory. `~/` alone stays allowed: it names no one.
  // The boundary only excludes path and word characters, so `file:///home/x`,
  // `$PATH:/home/x`, `a,/srv/x`, `[/mnt/x]` and `<code>/srv/x` are caught, while
  // a container path that merely contains the word (`/data/mnt/x`) is not.
  { rule: "home-path", re: /(?<![A-Za-z0-9._-])(\/home\/[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+|[A-Z]:\\Users\\[A-Za-z0-9._-]+)/g },
  // Host mount points that only exist on one machine. Container paths
  // (`/data/…`, `/models`, `/app`) are the documented alternative.
  { rule: "server-path", re: /(?<![A-Za-z0-9._-])(\/(?:mnt|media|srv|volume\d+)\/[A-Za-z0-9._-]+)/g },
  { rule: "email", re: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g },
];

// RFC 2606 / 6761 names: an address here reaches no one, so a docs example
// (`you@example.org` in a User-Agent) may use one.
const RESERVED_EMAIL_DOMAIN = /(?:^|\.)(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/**
 * Parses the denylist secret: comma or newline separated, blanks dropped.
 * @param {string | undefined} raw
 * @returns {string[]}
 */
export function parseDenylist(raw) {
  return (raw ?? "")
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** The denylist from `DOCS_OPSEC_DENYLIST` (a CI secret, never committed). */
export function denylistFromEnv(env = process.env) {
  return parseDenylist(env.DOCS_OPSEC_DENYLIST);
}

/**
 * Every opsec problem in `text`, with its 1-based line. Empty means it may be
 * published. A denylist hit reports the entry's number, never the term.
 * @param {string} text
 * @param {string[]} [denylist]
 * @returns {OpsecFinding[]}
 */
export function opsecFindings(text, denylist = []) {
  /** @type {OpsecFinding[]} */
  const out = [];
  const lines = text.split("\n");
  const lowered = denylist.map((t) => t.toLowerCase());
  lines.forEach((lineText, i) => {
    const line = i + 1;
    for (const m of lineText.matchAll(IPV4)) {
      const octets = m.slice(1, 5).map(Number);
      if (octets.some((o) => o > 255)) continue;
      const rule = ipv4Rule(octets[0], octets[1]);
      if (rule) out.push({ rule, match: m[0], line });
    }
    for (const { rule, re } of PATTERNS) {
      for (const m of lineText.matchAll(re)) {
        if (rule === "email") {
          if (!RESERVED_EMAIL_DOMAIN.test(m[1])) out.push({ rule, match: m[0], line });
          continue;
        }
        out.push({ rule, match: (m[1] ?? m[0]).trim(), line });
      }
    }
    const low = lineText.toLowerCase();
    lowered.forEach((term, j) => {
      // Report the rule, never the term: the denylist is a secret.
      if (low.includes(term)) out.push({ rule: "denylist", match: `denylist entry #${j + 1}`, line });
    });
  });
  return out;
}

/** Runs of printable text in binary data, one per line, so no rule spans two runs. */
function printableRuns(data) {
  return data
    .toString("utf8")
    .split(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]+/)
    .filter((run) => run.trim().length >= 4)
    .join("\n");
}

/** PNG text chunks (tEXt, zTXt, iTXt, decompressed) and EXIF (eXIf). */
function pngText(data) {
  const out = [];
  for (let at = 8; at + 8 <= data.length; ) {
    const length = data.readUInt32BE(at);
    const type = data.toString("latin1", at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === "tEXt" || type === "eXIf") out.push(printableRuns(body));
    else if (type === "zTXt") {
      const nul = body.indexOf(0);
      out.push(printableRuns(body.subarray(0, nul)), printableRuns(inflateSync(body.subarray(nul + 2))));
    } else if (type === "iTXt") {
      const nul = body.indexOf(0);
      const compressed = body[nul + 1] === 1;
      const lang = body.indexOf(0, nul + 3);
      const translated = body.indexOf(0, lang + 1);
      const text = body.subarray(translated + 1);
      out.push(printableRuns(body.subarray(0, translated)), printableRuns(compressed ? inflateSync(text) : text));
    } else if (type === "IEND") break;
  }
  return out.join("\n");
}

/** JPEG metadata: every APPn segment (JFIF, EXIF, XMP, ICC, ...) and comment, up to the image data. */
function jpegText(data) {
  const out = [];
  for (let at = 2; at + 4 <= data.length; ) {
    if (data[at] !== 0xff) break;
    const marker = data[at + 1];
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break; // end of image, or start of scan: no more metadata
    const length = data.readUInt16BE(at + 2);
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) out.push(printableRuns(data.subarray(at + 4, at + 2 + length)));
    at += 2 + length;
  }
  return out.join("\n");
}

/** WebP metadata chunks (EXIF, XMP). */
function webpText(data) {
  const out = [];
  for (let at = 12; at + 8 <= data.length; ) {
    const type = data.toString("latin1", at, at + 4);
    const length = data.readUInt32LE(at + 4);
    if (type === "EXIF" || type === "XMP ") out.push(printableRuns(data.subarray(at + 8, at + 8 + length)));
    at += 8 + length + (length % 2);
  }
  return out.join("\n");
}

/**
 * The text an image file carries, for the gate: an SVG's source, a PNG's,
 * JPEG's or WebP's metadata (EXIF, XMP, comments, text chunks). Any other
 * format, or one that will not parse, gives every printable run in the file,
 * so the gate fails closed rather than passing an image it cannot read.
 * @param {string} path
 * @param {Buffer} data
 * @returns {string}
 */
export function imageText(path, data) {
  const ext = path.toLowerCase().split(".").pop();
  try {
    if (ext === "svg") return data.toString("utf8");
    if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return pngText(data);
    if (data[0] === 0xff && data[1] === 0xd8) return jpegText(data);
    if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return webpText(data);
  } catch {
    // A truncated or malformed file: scan all of it.
  }
  return printableRuns(data);
}

/**
 * Every opsec problem in an image's text (see imageText). Lines count within
 * that text, not the file.
 * @param {string} path
 * @param {Buffer} data
 * @param {string[]} [denylist]
 * @returns {OpsecFinding[]}
 */
export function imageOpsecFindings(path, data, denylist = []) {
  return opsecFindings(imageText(path, data), denylist);
}
