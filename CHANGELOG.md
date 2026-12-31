# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- The docs gate takes its rules from [argus-cortex's npm package](https://www.npmjs.com/package/@dragonhound/argus-cortex) instead of a copy here (smk762/argus-ci#245). It now also refuses `/root/…`.

### Fixed

- The docs gate reads an image embedded in an SVG whose base64 is wrapped with `&#10;`; it stopped at the first line.
- The Trainers page's `docker run` no longer passes `--init`. With forge 0.6.0, docker's init exposes `ARGUS_FORGE_API_TOKEN` to training code.
- The Trainers page's `docker run` works with current forge: it passes `ARGUS_FORGE_API_TOKEN`, which forge needs for every write, and no longer mounts a Hugging Face cache where forge doesn't look.
- A late staging deploy of an older `dev` commit no longer takes the pending slot of the tip's deploy and then skips itself.
- A deploy from a tag or by hand needs a CI pass on a push to `dev` or `main`; a pull request's run no longer counts.
- The check that `main` is an ancestor of `dev` says it reports a push that has landed, rather than refusing it.
- `check-inbound.mjs` takes an absolute out-dir as it is, not as a path under `web/`.
- The docs drift job opens a pull request when the sync branch already holds the docs and none is open.
- The invariants citation test matches Bombadil exports, scripts cited with arguments, vendored scripts, the spec file, plural job citations, and job ids.

### Added

- A push to `main` is checked to be an ancestor of `dev`, matching the fast-forward `CLAUDE.md` "Branches" requires.

## [0.3.2] - 2026-12-27

### Fixed

- A CI run for an older `dev` commit that finishes late no longer deploys it over a newer one on staging.
- The docs drift job keeps its "Package docs sync blocked" issue open when it skips the push to keep a person's commit.
- The nightly Bombadil run length is chosen from a list, so it can't exceed the job's timeout.
- The dependency pin tests refuse every release below the patched one, not only the audited version.

### Added

- CI checks the branch rules: `main` follows `dev`.
- A test that every check `INVARIANTS.md` cites exists.

### Changed

- vramstoker's pages link PyPI, now that 0.8.0 is out there.
- The package docs are re-imported at each package's current `dev` head.
- The daily docs drift job builds the site and checks other repos' links into it (`check:inbound`) before it opens its PR. A synced doc that renamed a heading another repo links to used to pass the job.
- Rules that were only written down now have a check: no raw HTML or inline script in hand-written code, one third-party origin in the CSP, nothing under `/wiki/`, one Node and one Bombadil version across the workflows, and one version in `package.json` and `package-lock.json`.

## [0.3.1] - 2026-12-26

### Fixed

- `deploy.yml`'s `verify-ci` step now sets `working-directory: .` so tag deploys do not fail before checkout when `web/` does not exist yet.

## [0.3.0] - 2026-12-26

### Changed

- argus-iris is now vramstoker: its docs are at `/packages/vramstoker/`, and `/packages/iris/…` redirects there.

### Fixed

- The opsec gate reads a gzip file's header, which can hold the original file name, and refuses a gzip or brotli file with bytes after its compressed data. #95 read only the decompressed content.
- The opsec gate catches a private IPv4 address glued to a word (`HOST_10.…`, `ip10.…`) or inside a longer dotted run, which it used to pass.
- The opsec gate reads what an SVG's percent-encoded `data:` URIs hold, and base64 ones with parameters or escapes. Only plain base64 was decoded before.
- A published file that is not an image is decoded (UTF-16 with its byte order mark, gzip, brotli) before the opsec gate reads it, and one that is not text fails the gate. Such files were read as UTF-8 and passed.
- A `$'`, `` $` `` or `$&` in a page's title or description stays text in its JSON-LD block. It was expanded as a replacement pattern, which could close the script early.

## [0.2.0] - 2026-12-25

### Changed

- The daily docs drift job closes its own "Package docs sync blocked" issue once the docs are in step again or import cleanly. #61 stayed open after the sync it reported had merged.
- CI passes on a fork's or Dependabot's pull request, which GitHub gives no secrets: it warns and checks the docs against the built-in opsec patterns only. An empty `DOCS_OPSEC_DENYLIST` still fails every other run, the push to `dev` included.
- robots.txt now carries `Content-Signal: search=yes, ai-input=yes, ai-train=yes`, matching dragonhound.dev: search, answer engines and AI training may use the docs.
- The argus-iris docs are re-imported at its `dev` head (`0.6.1.dev4+g3b7eb56`). The package page had still been showing the previous import.
- Dependabot waits until a GitHub Actions release is 7 days old before proposing it (`cooldown`), so a bad or hijacked release has time to be caught.
- CI calls argus-ci at its `v1.0.0` release, pinned by commit SHA, instead of the moving `@v1` tag; Dependabot proposes each later argus-ci release as a PR.
- CI calls argus-ci at its `v1.2.0` release (suite-check and the pages-deploy action).

### Added

- Architecture decision records for this repo (#52): `docs/adr/` holds the index, cortex's template and ADRs 0001 to 0010, backfilled from `CLAUDE.md`, `INVARIANTS.md` and merged PRs. Each is `proposed` until a person accepts it.
- A release workflow (#80): a `v*` tag gets its GitHub Release from `release.yml`, with the version's `CHANGELOG.md` section as the notes. The run fails if the tag and `web/package.json` disagree or the section is missing, and a re-run refreshes the notes of a Release that already exists. v0.1.0's was made by hand.
- JSON-LD (`schema.org`) on every docs page: `WebSite` and `Organization` on each, a `WebPage` on the home page, and a `TechArticle` with breadcrumbs elsewhere. The block is written into the static HTML after the export, then hashed into the page CSP.
- [LoRA datasets](https://docs.dragonhound.dev/setup/lora-datasets/): how argus-curator, argus-lens, argus-forge and argus-proof take a folder of images to a trained LoRA, naming kohya sd-scripts, OneTrainer, diffusers, SDXL and Flux.
- argus-iris's installation guide under `/packages/iris/install/`, with per-platform prerequisites and a check that the install worked. The iris pages are re-imported with it, which also brings in ADRs 0011 to 0022.
- Property-based UI tests (#75): CI's `bombadil` job (argus-ci's reusable workflow) drives a browser around the static export at random for three minutes and checks `web/bombadil/spec.ts` in every state: heading ids and "On this page" anchors, the sidebar's current page, the theme toggle, the before/after slider and its dialog, sideways scroll, images, and `/packages/` pages, on top of Bombadil's defaults. It runs on `npm run build:bombadil`, the export without the per-page CSP, because Bombadil rewrites the inline scripts the CSP hashes and the page would never hydrate; the spec fails if a page does not hydrate, and it cancels clicks on off-site links so the run stays on the build. The job reports without failing (`continue-on-error`) while the spec beds in.
- `/llms.txt` ([llmstxt.org](https://llmstxt.org/)): a Markdown index of every page for coding agents and answer engines, built from the nav manifest like the sitemap, so a new page is in it without another step. Each service carries its summary, package guides carry their package's name, and decision records sit under `Optional`. The path answered 404 before.
- argus-lens's reference pages under `/packages/lens/` (smk762/argus-lens#171): installation, usage, backends and prompts, reconciliation, refinement, evaluation, HTTP server, Docker, Immich, GPU sharing, replay and dataset export. The lens README became an overview and these hold what it used to. Three setup pages that linked to sections of the old README now link to the matching pages here.
- A sitemap and robots.txt (#42): `/sitemap.xml` lists every page at its canonical URL (from the nav manifest, so a new page is in it without another step), and `/robots.txt` names it. Cloudflare's managed robots.txt, when on, is prepended to ours, so the `Sitemap:` line still reaches crawlers.
- Architecture decision records (#46): `docs:pull` imports each package's `docs/adr/` (the `README.md` index and every numbered `NNNN-*.md`, not the template) through the same opsec gate, and records each ADR's status, date, supersedes and superseded-by from its front matter. The index renders at `/packages/<short>/adr/` with its table of ADRs rebuilt from that front matter, and each ADR page shows its status line. argus-cortex's suite-wide ADRs 0001 to 0009 are the first, with its docs re-imported at its `dev` head.
- argus-lens's Supabase write-up under `/packages/lens/supabase-writeup/` (smk762/argus-lens#161): what it took to export structured captions to Supabase from Python, and an eval of an agent querying them with no tools, with Supabase's MCP server, and with docs written for agents. The argus-lens docs are re-imported at their `dev` head.
- **Before/after slider for package doc images.** A run of image-only paragraphs in an imported doc that holds one image whose alt text starts `Before:` (raw HTML such as GitHub's `<details>` between them is passed over) renders as a slider between that image and a variant, with thumbnails to pick the variant and an Enlarge dialog. The alt text up to its first colon is the label. Any other image renders as before. argus-atlas's README uses it for its Wellington frame in seven styles over the GLO-30 hillshade.
- [Body pose](https://docs.dragonhound.dev/setup/body-pose/) now covers generating in a pose (smk762/argus-puppet#1): argus-darkroom's `pose` input (a photo it checks, or keypoints), pose-varied teasers in argus-mint (reviewed pose files), and argus-puppet's adherence check (did the image hold the pose), with a section on why pose copying is not identity memorisation and three more limits (keypoints have no source photo; the adherence threshold is uncalibrated; nothing has run against a real pose ControlNet). The argus-puppet, argus-darkroom and argus-mint docs are re-imported at their `dev` heads, which carry those features.
- argus-echo under `/packages/echo/` (#28): its README, the contracts (`docs/api.md`, with the consent rules), the voice-cloning guide, the XTTS, Qwen and Whisper guides, Miso's API and configuration, and "Adding an engine", with a home-page entry.
- argus-herald under `/packages/herald/` (#30): its README and `docs/*.md` (digests and assisted drafting, posts that aren't releases, platforms and scheduling, media and the clip registry, metrics, the privacy gate), with a home-page entry.
- argus-retina under `/packages/retina/`: its README (the detector images, the HTTP contract, SingGuard, faces), with a home-page entry.
- argus-iris under `/packages/iris/` (#29): its README (with the guided demo and its screenshot) and the operating guide, with a home-page entry.
- argus-puppet under `/packages/puppet/`: its README and `docs/*.md` (overview, metrics, pose vector, conditioning, models, deploy, server, CLI), with a home-page entry.
- Body pose (`/setup/body-pose`): where argus-puppet sits between curator, Studio and Cull, forge, proof and lens, how to run it, and its limits (synthetic calibration, unusable crops, the COCO-WholeBody terms, GPU lease contention, the pose library's age check). The GPU host and MiVOLO service pages list puppet, and Moderation, What to run for which UI, the setup index and the home page link it.
- argus-scout under `/packages/scout/`: its README and `docs/*.md` (config, sources, signals, narrative, channels, API, operations, CLI), with a home-page entry.
- Immich: a "Remote machine learning on the GPU host" section (#15). It covers a minimal compose for the CUDA `immich-machine-learning` server, `MACHINE_LEARNING_MODEL_TTL`, the ML URL list with a CPU fallback (and what fails without one), and the Rich-logging startup hang with its `log_conf.json` workaround, which applies only up to v3.3.x. The GPU host's "Sharing one GPU" now covers immich-ml, which doesn't take part in the lease (iris support: smk762/argus-iris#29).

### Fixed

- The "drop the title heading" test reads each package page's markup from the one render the test file already does. It rendered every page again, and after the docs sync in #85 that took longer than the 5 second test limit, so CI failed on `dev`.
- The opsec gate's home-path and host-mount rules catch a path after any character but a path or word one, so `file:///home/…`, `$PATH:/home/…`, `a,/srv/…`, `[/mnt/…]` and `<code>/mnt/…` are refused too; a container path that only contains the word (`/data/mnt/x`) still passes.
- Imported images go through the opsec gate: `docs:pull` refuses, and `docs:check` reports, a hit in an SVG's source or in a PNG's, JPEG's or WebP's metadata (EXIF, XMP, comments, text chunks). Any other format is scanned whole, so the gate fails closed.
- An image src that leaves the package's repo once decoded and normalized (`https://raw.githubusercontent.com/<repo>/main/../../x.png`, `%2e%2e/…`, `..`) is no longer resolved, raw.githubusercontent.com URLs included.
- A heading whose text has no slug (only punctuation or emoji) gets no id, where a second one used to get `-1`.
- `docs:links` keeps balanced parentheses in a URL (`…/wiki/Foo_(bar)`) instead of cutting it at the first `)`.
- `check:overflow` really fails when the header link does a full page load: it marks the window before the click, where the old check compared against `/` and always passed.
- The opsec gate reads UTF-16 metadata too (EXIF `XPComment`, `XPAuthor` and the other Windows tags, a UNICODE `UserComment`, some XMP), which the UTF-8 reading cut into single characters and dropped.
- The image parsers leave nothing unread: a PNG's private and other non-pixel chunks (iCCP, caBX, custom ones), a JPEG's segments through every scan to EOI, a WebP's non-pixel chunks, and any bytes after the image's end are scanned. A chunk or segment that runs past the end, a JPEG segment length below 2, a stray byte where a JPEG marker belongs, or a missing IEND/EOI makes the gate scan the whole file instead of passing what it had read.
- The vitest opsec gate scans the metadata of the images under `src/app` and `src/content` (`favicon.ico`, `apple-icon.png`), where it used to skip them; only tests and fonts are left out.
- The home-path rule catches a Windows path in any case and with either slash or an escaped backslash (`c:\users\x`, `C:/USERS/x`, `C:\\Users\\x`).
- `check:overflow`'s local server refuses a path that leaves `out/` for a sibling sharing its name as a prefix (`/../out-old/…`); it compared a bare string prefix.
- The opsec gate inflates a PNG's ICC profile (iCCP) before reading it, decodes an SVG saved as UTF-16 or gzipped (`.svgz`), and reads the images an SVG embeds as `data:` URIs, EXIF and all.
- The vitest opsec gate covers `web/public` too (icons, the web manifest, `_redirects`), and reads an SVG as an image rather than as UTF-8 text.
- The opsec gate's functions take the denylist as a required argument, so a caller that leaves it out fails instead of skipping the private terms.
- An imported doc's image under a hidden folder (`.claude/`), an agent or planning file name or a notebook is not resolved, as such a page isn't.
- `docs:links` ends a URL before markdown emphasis, a strike, a JSX brace or an escape's backslash (`**https://…**`), which it used to request and report broken, and finds the sources from a checkout path with a space in it.
- `check:overflow`'s local server answers 500 when serving a file fails, instead of an unhandled rejection that ended the check.
- A heading slug keeps combining marks (Devanagari vowel signs, a decomposed accent), as GitHub's does.
- `docs:pull` writes all or nothing: every package's docs and images are staged beside their folders, swapped in only once all are written, and the record last; an error at any step (a disk error, a path that leaves its folder, a bad page) puts back the folders and record as they were, instead of leaving them deleted, half-written or out of step with the record.
- The workflows pin `actions/checkout` and `actions/setup-node` to a full commit SHA (the tag in a comment), so a repointed tag can't change what CI runs.

- The docs opsec gate reads every file under `src/app`, `src/content` and `web/public`, not only `.md`, `.mdx`, `.ts` and `.tsx`: `.js`, `.json`, `.yaml`, `.txt`, `.css` and other text files are checked as text, images and icons (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.avif`, `.ico`, `.svg`, `.svgz`) are scanned for metadata or source, and only tests and font files (`.woff`, `.woff2`, `.ttf`, `.otf`) are skipped.
- GPU host: immich-ml under argus-iris describes what iris 0.2.1 ships (`adapter: external`, `evict_by: stop`, the policy rule and `IRIS_AGENT_CONTAINERS`) instead of planned support. argus-iris is public, so its issue is linked again (#25).
- Link previews: every page now has a 1200×630 card image (`web/src/app/opengraph-image.tsx`, drawn at build time and served as `image/png`) and a `summary_large_image` card. The home page's title no longer repeats the site name ("Argus docs · Argus docs"), and pages keep the site name and type in their Open Graph tags.

## [0.1.0] - 2026-11-20

### Added

- argus-mint, argus-survey and argus-mask under `/packages/` (#5): each README, `docs/*.md` and design doc (survey's `SPEC.md`, mask's `spec.md`), with home-page entries linking their demos (Assay, Sightline, Mask).
- An inbound-link check (`npm run check:inbound`, in CI after the build). `web/schema/inbound.json` lists the handbook pages and `#anchors` that other repos link to: Studio's concept pages and redirects, and the UI READMEs' `which-services` anchors. CI fails if the static export no longer has one, so a synced doc that renames a heading can't silently break them.
- argus-quarry's and argus-forge's READMEs, no longer held: their host mount paths were replaced upstream (smk762/argus-quarry#36, smk762/argus-forge#39).
- The site: a Next.js static export in `web/`, served at https://docs.dragonhound.dev. Moved from argus-studio's `/docs` (smk762/argus-studio#170, #172), with the `/docs` prefix dropped:
  - **Setup and services** (`/setup/`): the overview, moderation, what to run for which UI, and one page per external service, from the service registry (`web/src/content/services.ts`).
  - **Packages** (`/packages/`): each package's README and `docs/` pages, imported from its `dev` branch at a recorded commit by `npm run docs:pull`, held to the record by `npm run docs:check`, and gated by the docs opsec check.
  - A home page for the suite, and a `/packages/` index with each package's version and commit.
- The docs shell: header (Argus mark, links to the demo UIs, theme toggle), sidebar, breadcrumb, prev/next, "On this page", footer, light and dark themes from the vendored Dragonhound shared layer (`web/vendor/dh`, dh-shared 1.2.1).
- A hash-based CSP on every page and an `_headers` file for Cloudflare Pages (`web/scripts/csp.mjs`), and `_redirects` from Studio's old `/docs/setup/*` and `/docs/packages/*` paths.
- CI (`ci.yml`): docs check, lint, typecheck, tests with the opsec denylist, the static build, a 390 px phone check over every route in both themes, and the dh-shared drift check. `deploy.yml` (Cloudflare Pages, creates the project when missing), `docs-drift.yml` (daily package docs sync PR), `docs-links.yml` (weekly external link check) and `suite.yml` (argus-ci suite check).

### Fixed

- Package pages' canonical and Open Graph URLs named `/docs/packages/…`, which does not exist; they now name `/packages/…`.
- Imported package docs: a reference-style image (`![CI][badge]`) is dropped like an inline badge, or loads from the vendored copy when it is the package's own; a malformed `%` escape in a doc's link no longer fails the build, and a root-relative link is decoded like a relative one; GFM footnote references and back-links land (their `id`s are kept); an ordered list keeps its `start` number.
- Hand-written pages: two `##`/`###` headings with the same text get distinct ids (`usage`, `usage-1`), set at compile time by `web/scripts/remark-heading-ids.mjs`.
- The opsec gate fails in GitHub Actions when `DOCS_OPSEC_DENYLIST` is unset or empty (a fork or Dependabot run, a renamed secret) instead of passing without the private denylist.
- Package docs synced to every `dev` HEAD again (#6): the LAN host name the opsec gate refused was replaced upstream (smk762/argus-lens#127, smk762/argus-curator#178, smk762/argus-proof#95, smk762/argus-cortex#119, smk762/argus-mask#140).
- A link in a package doc's table no longer widens the page on a phone: the table's scroll wrapper is now positioned, so the link's visually hidden "(opens in new tab)" text stays inside it.
- A theme choice survives a browser that blocks cookies (#11): the vendored Dragonhound shared layer is re-synced to dh-shared 1.2.10, which falls back to `localStorage`.

[Unreleased]: https://github.com/smk762/argus-handbook/compare/v0.3.2...dev
[0.3.2]: https://github.com/smk762/argus-handbook/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/smk762/argus-handbook/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/smk762/argus-handbook/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/smk762/argus-handbook/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/smk762/argus-handbook/releases/tag/v0.1.0
