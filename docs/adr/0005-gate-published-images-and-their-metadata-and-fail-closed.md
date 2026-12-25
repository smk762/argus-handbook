---
status: proposed
date: 2026-12-04
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [opsec, images]
---

# 0005. Gate published images and their metadata, and fail closed on what the parser can't read

## Context and problem

An imported doc's images are copied into the site, because `img-src 'self'` blocks the package's raw GitHub URLs
(smk762/argus-studio#169, Approach 3). The opsec gate ([ADR-0003](0003-the-opsec-gate-refuses-and-never-redacts.md))
read text files only. An audit finding reported that imported images were published unscanned (#53), and a second
that the handbook's own images were never scanned either (#55). An image carries text: an SVG's source, and a raster's
EXIF, XMP, comments and text chunks.

## Decision drivers

- Audit findings classed as fail-open: imported images bypass the gate (#53); published images are never scanned (#55);
  the parsers skip data they cannot read (#55, #66); a file is parsed by its name, not its bytes (#68).
- A crafted image must not exhaust memory in the gate (#73).

## Considered options

1. **Read the text an image carries and run the same rules over it; refuse on a hit.** Chosen in #53.

No other option is recorded.

## Decision

- `imageOpsecFindings` in `web/scripts/opsec.mjs` reads an SVG's source and a PNG's, JPEG's or WebP's metadata, and runs
  the rules of ADR-0003 over the text. Any other format is scanned whole (#53).
- No part of a file goes unread but the pixel data: every PNG and WebP chunk other than the image data, every JPEG
  segment, and the bytes after the image ends. Text is also read as UTF-16 (#55).
- Compressed text is inflated first: a PNG's ICC profile and compressed text chunks, a gzipped SVG, and streams left
  after the image ends. An SVG saved as UTF-16 is decoded, and the raster images an SVG embeds as `data:` URIs are read
  too (#56, #66, #72).
- A file the parser cannot follow is scanned whole, compressed streams included, and never passes on what was read
  before the fault (#55, #66). A raster is recognised by its bytes, whatever its name says (#68).
- Inflating stops at 4 MiB. Crossing the cap fails the gate; it does not fall back to the raw bytes, which would let
  the image pass (#73).
- It covers imported images (`docs:pull` refuses and writes nothing, `docs:check` reports) and the handbook's own under
  `web/src/app`, `web/src/content` and `web/public` (#53, #55, #56).
- An imported image must resolve inside the package's own repo, and not under a hidden folder, an agent or planning
  file name or a notebook (#53, #56).

`INVARIANTS.md` names the tests, in `docsOpsec.test.ts` ("imageOpsecFindings" and the SVG, ICC and compressed-text
cases) and `packageDocs.test.ts` ("never resolves an image outside the package's repo, raw.githubusercontent.com or
relative").

## Consequences

- Good: a private address or a path in an image's metadata refuses the import, as it would in a page (#53).
- Bad: the pixels are not read, so text shown in a screenshot is not checked (#55: the image data chunks are the ones
  skipped).
- Bad: the gate now holds its own PNG, JPEG, WebP and SVG readers, and each gap in them was found by audit after it
  shipped (#55, #56, #66, #68, #72, #73).

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#169, Approach 3 (images are vendored).
- smk762/argus-handbook#53 (images go through the gate; image path containment).
- smk762/argus-handbook#55 (UTF-16, every chunk and trailer, the handbook's own images).
- smk762/argus-handbook#56 (ICC profile, UTF-16 and gzipped SVG, embedded images, `web/public`, excluded paths).
- smk762/argus-handbook#66, smk762/argus-handbook#72 (compressed text in a malformed image and after its end).
- smk762/argus-handbook#68 (read by bytes, not name).
- smk762/argus-handbook#73 (the 4 MiB cap).
- `INVARIANTS.md` (the published-image, `web/public`, SVG and image-path rows).
