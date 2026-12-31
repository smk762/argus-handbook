// What the opsec gate reads in a published file that isn't plain text: an SVG's source, an image's EXIF/XMP/comments,
// UTF-16, gzip and brotli. The rules are argus-cortex's (@dragonhound/argus-cortex/opsec), run over that text here and
// over plain docs by src/lib/docsOpsec.ts (the vitest gate over the handbook's own pages) and scripts/package-docs.mjs
// (every package doc, before it is written).
//
// The gate refuses, never redacts: the author swaps in a placeholder (`<GPU_HOST>`, `<LAN_HOST>`, `<AGENT_HOST>`) or a
// container path. For an imported package doc, that fix happens in the package's repo, never in the handbook's copy.

/** @typedef {import("@dragonhound/argus-cortex/opsec").OpsecFinding} OpsecFinding */

import { isUtf8 } from "node:buffer";
import { brotliDecompressSync, constants as zlibConstants, gunzipSync, inflateSync } from "node:zlib";

import { opsecFindings as sharedFindings, parseDenylist } from "@dragonhound/argus-cortex/opsec";

/** The denylist from `DOCS_OPSEC_DENYLIST` (a CI secret, never committed). */
export function denylistFromEnv(env = process.env) {
  return parseDenylist(env.DOCS_OPSEC_DENYLIST);
}

/**
 * Every opsec problem in a doc's text. `user@host` is allowed: the package docs write `user:pass@host` in URL syntax and
 * `NAME@WEIGHT` in a CLI's options, and a real host after the `@` is still refused by the address, email and denylist rules.
 * @param {string} text
 * @param {string[]} denylist required: `[]` is the way to say there is none
 * @returns {OpsecFinding[]}
 */
export function opsecFindings(text, denylist) {
  return sharedFindings(text, denylist, { userAtHost: false });
}

/** Runs of printable text in binary data, one per line, so no rule spans two runs. */
function utf8Runs(data) {
  return data
    .toString("utf8")
    .split(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]+/)
    .filter((run) => run.trim().length >= 4);
}

/**
 * Runs of Latin text stored as UTF-16 (EXIF XPComment/XPAuthor/..., a UNICODE
 * UserComment, some XMP), where each ASCII character is followed (LE) or led
 * (BE) by a zero byte, so the UTF-8 split cuts it into single characters.
 * Big-endian text read one byte in is little-endian, so the two alignments
 * cover both. Anything outside Latin ends a run, which keeps the noise of
 * binary data read as UTF-16 (mostly CJK and surrogates) out of the text.
 */
function utf16Runs(data) {
  const runs = [];
  for (const shifted of [data, data.subarray(1)]) {
    const even = shifted.subarray(0, shifted.length - (shifted.length % 2));
    for (const run of even.toString("utf16le").split(/[^\t\n\r\x20-\x7e\u00a0-\u024f]+/)) {
      if (run.trim().length >= 4) runs.push(run);
    }
  }
  return runs;
}

/** Every printable run, read as UTF-8 and as UTF-16, one per line. */
function printableRuns(data) {
  return [...utf8Runs(data), ...utf16Runs(data)].join("\n");
}

// A truncated stream gives what it holds instead of throwing, so its text is still read.
// The output cap stops a small highly-compressible stream (a zip bomb in an imported
// image) from expanding without bound. Hitting it fails the gate: falling back to the
// raw bytes would let that image pass, because the secret is only visible once inflated.
const INFLATE_CAP = 4 * 1024 * 1024;
const INFLATE = { finishFlush: zlibConstants.Z_SYNC_FLUSH, maxOutputLength: INFLATE_CAP };

class InflateCap extends Error {
  constructor() {
    super(`compressed image text inflates past ${INFLATE_CAP} bytes`);
    this.name = "InflateCap";
  }
}

/** Runs a decompressor, naming the cap when that is what stopped it. */
function capped(decompress) {
  try {
    return decompress();
  } catch (error) {
    if (error && error.code === "ERR_BUFFER_TOO_LARGE") throw new InflateCap();
    throw error;
  }
}

/** @param {Buffer} data @param {boolean} gzip @param {number} [maxOutputLength] */
function inflateCapped(data, gzip, maxOutputLength = INFLATE_CAP) {
  return capped(() => (gzip ? gunzipSync : inflateSync)(data, { ...INFLATE, maxOutputLength }));
}

/** @param {Buffer} data @param {boolean} gzip @param {number} maxOutputLength */
function inflateCappedInfo(data, gzip, maxOutputLength) {
  return capped(() => (gzip ? gunzipSync : inflateSync)(data, { ...INFLATE, maxOutputLength, info: true }));
}

/** The printable runs of zlib data, inflated; data that won't inflate fails closed via Malformed so the whole file is scanned. */
function inflatedRuns(data) {
  try {
    return printableRuns(inflateCapped(data, false));
  } catch (error) {
    if (error instanceof InflateCap) throw error;
    throw new Malformed("compressed PNG text failed to inflate");
  }
}

/**
 * The text of every zlib or gzip stream that starts anywhere in data, inflated
 * as far as it goes: a file the parsers cannot follow may still hold
 * compressed text (zTXt, iTXt, iCCP, a .svgz), which raw bytes never show.
 * Total inflated output across the whole scan is capped at INFLATE_CAP, and
 * offsets already consumed by a valid stream are skipped.
 */
function compressedRuns(data) {
  const out = [];
  let remaining = INFLATE_CAP;
  for (let at = 0; at + 2 < data.length; at++) {
    const gzip = data[at] === 0x1f && data[at + 1] === 0x8b && data[at + 2] === 0x08;
    // A zlib header: deflate, a window of at most 32 KiB, no preset dictionary, and the check bits.
    const zlib = (data[at] & 0x0f) === 8 && data[at] >> 4 <= 7 && !(data[at + 1] & 0x20) && ((data[at] << 8) | data[at + 1]) % 31 === 0;
    if (!gzip && !zlib) continue;
    if (remaining <= 0) throw new InflateCap();
    try {
      const { buffer, engine } = inflateCappedInfo(data.subarray(at), gzip, remaining);
      remaining -= buffer.length;
      const runs = printableRuns(buffer);
      if (runs) out.push(runs);
      if (engine.bytesWritten > 1) at += engine.bytesWritten - 1;
    } catch (error) {
      if (error instanceof InflateCap) throw error;
      // Not a stream after all.
    }
  }
  return out.join("\n");
}

/** Printable text and every zlib or gzip stream. Used for a tail the parser does not structure. */
function scannedRuns(data) {
  return [printableRuns(data), compressedRuns(data)].filter(Boolean).join("\n");
}

/** A structure the parser cannot follow: imageText falls back to scanning the whole file. */
class Malformed extends Error {}

/** `data[start, start + length)`, or Malformed if that runs past the end. */
function within(data, start, length) {
  if (start + length > data.length) throw new Malformed(`a block runs past the end of the file (${start} + ${length} > ${data.length})`);
  return data.subarray(start, start + length);
}

// Chunks that hold only pixel data. Every other chunk is scanned, the ones the
// spec gives no text to (caBX/C2PA, private chunks) included; iCCP is inflated first.
const PNG_PIXELS = new Set(["IDAT", "fdAT"]);

/**
 * PNG metadata: text chunks (tEXt, zTXt, iTXt, decompressed), the ICC profile (iCCP, decompressed), EXIF, every other
 * non-pixel chunk, and any bytes after IEND. A chunk that runs past the end,
 * or no IEND, is Malformed.
 */
function pngText(data) {
  const out = [];
  for (let at = 8; ; ) {
    if (at + 8 > data.length) throw new Malformed("PNG ends before IEND");
    const length = data.readUInt32BE(at);
    const type = data.toString("latin1", at + 4, at + 8);
    const body = within(data, at + 8, length);
    within(data, at + 8 + length, 4); // the CRC
    at += 12 + length;
    if (type === "IEND") {
      out.push(scannedRuns(data.subarray(at)));
      break;
    }
    if (PNG_PIXELS.has(type)) continue;
    if (type === "zTXt" || type === "iCCP") {
      // name, NUL, compression method (0 = deflate), then zlib data (the text, or an ICC profile whose desc/cprt tags carry names).
      const nul = body.indexOf(0);
      if (nul === -1 || nul + 2 > body.length || body[nul + 1] !== 0) {
        throw new Malformed(`PNG ${type} chunk missing NUL separator or valid compression method`);
      }
      out.push(printableRuns(body.subarray(0, nul)), inflatedRuns(body.subarray(nul + 2)));
    } else if (type === "iTXt") {
      const nul = body.indexOf(0);
      if (nul === -1 || nul + 3 > body.length) throw new Malformed("PNG iTXt chunk missing NUL separator or compression header");
      const compressed = body[nul + 1] === 1;
      const lang = body.indexOf(0, nul + 3);
      if (lang === -1) throw new Malformed("PNG iTXt chunk missing language NUL separator");
      const translated = body.indexOf(0, lang + 1);
      if (translated === -1) throw new Malformed("PNG iTXt chunk missing translated keyword NUL separator");
      const text = body.subarray(translated + 1);
      out.push(printableRuns(body.subarray(0, translated)), compressed ? inflatedRuns(text) : printableRuns(text));
    } else out.push(scannedRuns(body));
  }
  return out.join("\n");
}

/**
 * JPEG metadata: every APPn segment (JFIF, EXIF, XMP, ICC, ...) and comment,
 * through every scan to EOI, then any bytes after EOI (a trailer, a second
 * JPEG with its own EXIF). A segment length below 2, a non-0xFF byte where a
 * marker belongs, a segment past the end, or no EOI is Malformed.
 */
function jpegText(data) {
  const out = [];
  for (let at = 2; ; ) {
    if (at + 2 > data.length) throw new Malformed("JPEG ends before EOI");
    if (data[at] !== 0xff) throw new Malformed(`no JPEG marker at byte ${at}`);
    const marker = data[at + 1];
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9) {
      out.push(scannedRuns(data.subarray(at + 2)));
      break;
    }
    if (at + 4 > data.length) throw new Malformed("JPEG segment header runs past the end");
    const length = data.readUInt16BE(at + 2);
    if (length < 2) throw new Malformed(`JPEG segment length ${length} at byte ${at}`);
    const body = within(data, at + 4, length - 2);
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) out.push(printableRuns(body));
    at += 2 + length;
    if (marker === 0xda) {
      // Entropy-coded data: 0xFF is followed by 0x00 (a stuffed byte), a restart
      // marker or a fill byte; anything else is the next marker.
      while (at < data.length) {
        if (data[at] !== 0xff) at += 1;
        else if (data[at + 1] === 0x00 || (data[at + 1] >= 0xd0 && data[at + 1] <= 0xd7)) at += 2;
        else if (data[at + 1] === 0xff) at += 1;
        else break;
      }
    }
  }
  return out.join("\n");
}

// Chunks that hold only image data. Every other chunk (EXIF, XMP, ICCP,
// unknown ones) is scanned.
const WEBP_PIXELS = new Set(["VP8 ", "VP8L", "ALPH", "ANMF"]);

/**
 * WebP metadata: every non-pixel chunk, and any bytes after the RIFF container.
 * A chunk or container that runs past the end is Malformed.
 */
function webpText(data) {
  const out = [];
  const end = 8 + data.readUInt32LE(4);
  if (end > data.length) throw new Malformed("WebP RIFF size runs past the end");
  for (let at = 12; at < end; ) {
    if (at + 8 > end) throw new Malformed("WebP chunk header runs past the container");
    const type = data.toString("latin1", at, at + 4);
    const length = data.readUInt32LE(at + 4);
    if (at + 8 + length > end) throw new Malformed(`WebP chunk ${type} runs past the container`);
    if (!WEBP_PIXELS.has(type)) out.push(printableRuns(data.subarray(at + 8, at + 8 + length)));
    at += 8 + length + (length % 2);
  }
  out.push(scannedRuns(data.subarray(end)));
  return out.join("\n");
}

const GZIP = Buffer.from([0x1f, 0x8b]);

/** The bytes of percent-encoded text. A `%` that starts no escape (`100%`) stays as it is. */
function percentDecoded(text) {
  // latin1 holds one byte per character, so an escape can stand for any byte.
  const latin1 = Buffer.from(text, "utf8").toString("latin1");
  return Buffer.from(latin1.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1");
}

/** XML with its numeric character references (`&#10;`, `&#xA;`) decoded. One past the last code point stays as it is. */
function charRefsDecoded(xml) {
  return xml.replace(/&#(?:x([0-9a-f]+)|([0-9]+));/gi, (ref, hex, dec) => {
    const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : ref;
  });
}

// The head of a `data:` URI: an optional type (a browser takes a malformed one, `text`, as text), any parameters, and the comma.
const DATA_URI = /data:(?:[a-z0-9.+-]+(?:\/([a-z0-9.+-]+))?)?((?:;[^,;:"'<>]*)*),/gi;

/**
 * What the `data:` URIs in an SVG's source hold: every base64 payload and every
 * payload with a percent-escape in it, whatever its type. A percent-encoded
 * payload is read on to the next `data:` URI, not to its closing quote: which
 * quote closes it depends on how it was written, and stopping early would leave
 * the rest unread. Reading too far can only report a hit twice. Character
 * references are decoded first, as an XML parser does: editors wrap base64 with
 * `&#10;`, which would otherwise end the payload.
 * @param {string} xml
 * @returns {{ ext: string, bytes: Buffer }[]}
 */
function embeddedFiles(xml) {
  const source = charRefsDecoded(xml);
  const out = [];
  const heads = [...source.matchAll(DATA_URI)];
  heads.forEach((head, i) => {
    const [, subtype = "", params] = head;
    const ext = subtype.toLowerCase() === "svg+xml" ? "svg" : subtype.toLowerCase();
    const payload = source.slice(head.index + head[0].length, heads[i + 1]?.index);
    if (/;\s*base64\s*$/i.test(params)) {
      const base64 = percentDecoded(/^[A-Za-z0-9+/=%\s]*/.exec(payload)[0]).toString("latin1");
      out.push({ ext, bytes: Buffer.from(base64.replace(/\s+/g, ""), "base64") });
    } else if (/%[0-9a-f]{2}/i.test(payload)) out.push({ ext, bytes: percentDecoded(payload) });
  });
  return out;
}

/**
 * An SVG's source, decoded by its BOM or zero bytes (UTF-16 LE or BE, else
 * UTF-8), gunzipped first when it is gzipped (`.svgz`), followed by the text of
 * what its `data:` URIs hold (see embeddedFiles), which the source alone only
 * shows as base64 or percent-encoded.
 */
function svgText(data, depth) {
  if (data.subarray(0, 2).equals(GZIP)) data = inflateCapped(data, true);
  let source;
  if ((data[0] === 0xff && data[1] === 0xfe) || (data[0] !== 0 && data[1] === 0)) source = data.toString("utf16le");
  else if ((data[0] === 0xfe && data[1] === 0xff) || (data[0] === 0 && data[1] !== 0)) {
    const even = Buffer.from(data.subarray(0, data.length - (data.length % 2)));
    source = even.swap16().toString("utf16le");
  } else source = data.toString("utf8");
  // A raster file renamed .svg decodes as noise and never throws, so the caller
  // would not fall back to a full scan. Only real markup is SVG.
  if (!source.replace(/^\uFEFF/, "").trimStart().startsWith("<")) throw new Malformed("SVG input is not XML");
  const embedded = [];
  for (const { ext, bytes } of embeddedFiles(source)) {
    if (depth < 4) embedded.push(imageText(`embedded.${ext}`, bytes, depth + 1));
    else {
      // Deeper nesting is not parsed as an image. The payload is still scanned, or its text would pass.
      embedded.push(scannedRuns(bytes));
    }
  }
  return [source, ...embedded].join("\n");
}

/**
 * The text an image file carries, for the gate: an SVG's source (see svgText), a PNG's,
 * JPEG's or WebP's metadata (EXIF, XMP, comments, text and unknown chunks, and
 * anything after the image's end). Any other format, or one whose structure
 * does not parse (truncated, a bad length, a missing end marker, or a `.svg`
 * that is not markup), gives every printable run in the file and in every zlib
 * or gzip stream in it, so the gate fails closed rather than passing an image
 * it cannot read, compressed text included. The raster signatures are checked
 * before the file name, so a PNG, JPEG or WebP named `.svg` is still read as
 * that format.
 * @param {string} path
 * @param {Buffer} data
 * @param {number} [depth] how many SVGs deep this image is embedded
 * @returns {string}
 */
export function imageText(path, data, depth = 0) {
  const ext = path.toLowerCase().split(".").pop();
  try {
    if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return pngText(data);
    if (data[0] === 0xff && data[1] === 0xd8) return jpegText(data);
    if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return webpText(data);
    if (ext === "svg" || ext === "svgz") return svgText(data, depth);
  } catch (error) {
    if (error instanceof InflateCap) throw error;
    // A truncated or malformed file (Malformed, or a read past the end): scan all of it.
  }
  return [printableRuns(data), compressedRuns(data)].join("\n");
}

/**
 * Every opsec problem in an image's text (see imageText). Lines count within
 * that text, not the file.
 * @param {string} path
 * @param {Buffer} data
 * @param {string[]} denylist required, as for opsecFindings
 * @returns {OpsecFinding[]}
 */
export function imageOpsecFindings(path, data, denylist) {
  return opsecFindings(imageText(path, data), denylist);
}

/**
 * The text of a published file that is not an image: UTF-8, UTF-16 with a byte
 * order mark, or either of them gzipped (its header included) or in a `.br`
 * file. Anything else (a PDF, an archive, UTF-16 without its mark, bytes after
 * the compressed data) throws, so the gate fails on a file
 * it cannot read rather than passing it.
 * @param {string} path
 * @param {Buffer} data
 * @returns {string}
 */
export function fileText(path, data) {
  const gzip = data.subarray(0, 2).equals(GZIP);
  let bytes = data;
  // Brotli has no signature, so only the name tells.
  if (gzip || /\.br$/i.test(path)) {
    const { buffer, engine } = capped(() =>
      gzip ? gunzipSync(data, { ...INFLATE, info: true }) : brotliDecompressSync(data, { maxOutputLength: INFLATE_CAP, info: true }),
    );
    // Node drops what follows the stream (for gzip, only after zero padding; else it throws).
    if (engine.bytesWritten !== data.length) throw new Error(`${path} has bytes after its compressed data, which the opsec gate can't read`);
    bytes = buffer;
  }
  let text;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder("utf-16le").decode(bytes);
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder("utf-16be").decode(bytes);
  else if (isUtf8(bytes)) text = bytes.toString("utf8");
  if (text === undefined || text.includes("\0")) {
    throw new Error(`${path} is not text the opsec gate can read: publish it as UTF-8 text, or teach scripts/opsec.mjs its format`);
  }
  // A gzip header can name the original file and hold a comment, which the content doesn't show.
  return gzip ? `${text}\n${printableRuns(data)}` : text;
}

/**
 * Every opsec problem in a published file that is not an image (see fileText).
 * @param {string} path
 * @param {Buffer} data
 * @param {string[]} denylist required, as for opsecFindings
 * @returns {OpsecFinding[]}
 */
export function fileOpsecFindings(path, data, denylist) {
  return opsecFindings(fileText(path, data), denylist);
}
