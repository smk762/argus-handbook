# INVARIANTS.md — argus-handbook

What must never happen in this repo, and the check that catches it. Each row names its check, so a failing check
names its row: fix the change, not the check. Add a row with every new check; a rule no check covers stays in
CLAUDE.md until one does. Tests are vitest files under `web/src/`; CI is `.github/workflows/ci.yml`.

| Never | Enforced by |
|---|---|
| A hand edit to an imported doc (`web/src/content/packages/**`, `web/public/package-docs/**`) or to `web/schema/docs.json`: a byte that no longer matches the record | `npm run docs:check` (`scripts/package-docs.mjs --check`) in `ci.yml`; `packageDocs.test.ts` "matches the committed files (docs:check passes, offline)" |
| An agent or planning file (CLAUDE.md, AGENTS.md, TODO.md, `.claude/`) or a lab notebook on a package's allowlist | `packageDocs.test.ts` "never imports agent, planning or notebook files" |
| The ADR template (`docs/adr/0000-template.md`) imported as a page | `packageDocs.test.ts` "are imported from cortex: the index, then 0001 to 0009 at least, never the template" |
| A published page (hand-written or imported) naming a private, CGNAT or link-local address, a home-directory or host-mount path, a real email address or a denylist term | `docsOpsec.test.ts` "published docs opsec gate"; `packageDocs.test.ts` "pass the opsec gate as rendered"; `npm run docs:check` in `ci.yml` |
| A published image (under `web/src/app`, `web/src/content`, `web/public` or an imported one) whose metadata (EXIF, XMP, comments, text or unknown chunks, a compressed ICC profile, UTF-16 included, or bytes after its end), or an SVG's source (UTF-16 or gzipped included, and the images it embeds as data URIs), names a private address, a home or host-mount path, an email or a denylist term; or one the parser can't follow passing on what it read | `docsOpsec.test.ts` "published docs opsec gate" and "imageOpsecFindings"; `npm run docs:check` in `ci.yml` |
| `docs:pull` writing anything when the opsec gate refuses one fetched file | `scripts/package-docs.mjs` (gates every file before writing; "nothing was written") |
| An opsec denylist hit that echoes the term | `docsOpsec.test.ts` "reports a denylist hit without echoing the term" |
| The opsec gate running in GitHub Actions without the private denylist, or called with none at all | `docsOpsec.test.ts` "refuses to run without the denylist in GitHub Actions", "has the private denylist when running in GitHub Actions", "refuses to run without a denylist" |
| A local edit to `web/vendor/dh/` | `ci.yml` job `dh-shared` (`vendor/dh/sync-shared.mjs --check`) |
| `web/public/dh-theme.js` differing from `web/vendor/dh/dh-theme.js` | `dhShared.test.ts` "serves the vendored theme script unchanged" |
| An imported page rendered with a `style` attribute, raw HTML, a script or a remote image | `packageDocs.test.ts` "render without a style attribute, raw HTML, a script or a remote image, so the CSP needs nothing new" |
| An image resolved from outside the package's own repo | `packageDocs.test.ts` "never resolves an image outside the package's repo, raw.githubusercontent.com or relative" |
| A route that scrolls sideways at 390 px, logs a console error or trips a CSP violation, in either theme | `scripts/check-overflow.mjs` (`npm run check:overflow`) in `ci.yml` job `static-overflow` |
| An in-site link, from an imported doc or the handbook's own pages, that misses its page or heading | `packageDocs.test.ts` "emit only in-site links that land on a page and a heading", "land on a page and a heading that exist" |
| Another repo's link into the handbook (`web/schema/inbound.json`) that misses its page or heading | `scripts/check-inbound.mjs` (`npm run check:inbound`) in `ci.yml` job `static-overflow` |
| A service in `services.ts` without its page, its `<ServiceFacts id>`, users, official guides or a docs nav entry | `services.test.ts` "has a page, users and official guides", "puts every service in the docs nav" |
| A route on disk missing from the sitemap, or a sitemap robots.txt doesn't name | `sitemap.test.ts` "lists every page once, as its canonical URL with the trailing slash", "is named in robots.txt" |
| CLAUDE.md without the argus-suite block, or this repo's row missing from argus-cortex's SUITE.md | `suite.yml` (argus-ci's suite-check) |
