---
status: proposed
date: 2026-11-14
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [static, csp, security]
---

# 0006. Static export only, with a build-time hash CSP and no raw HTML

## Context and problem

The site is served by Cloudflare Pages as files (#1). There is no server to mint a nonce per request, so a strict
Content-Security-Policy has to be worked out when the site is built (`web/scripts/csp.mjs` header). Most of the pages
are markdown written in other repos
([ADR-0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md)), and markdown can carry
raw HTML, inline styles, scripts and remote images.

## Decision drivers

- No server build or runtime config (#1).
- Rendering must be CSP-neutral: "no `dangerouslySetInnerHTML`, no `rehype-raw`, no new inline `<script>` or `<style>`,
  and no third-party origins" (smk762/argus-studio#169, Approach 4).
- Hashing at build time is safe only because the exported HTML holds no user content (`csp.mjs` header).

## Considered options

1. **A static export, with each page's inline scripts hashed into its own `<meta>` CSP after the build.** Chosen in #1,
   ported from argus-studio's static demo (`csp.mjs` header).
2. **A nonce CSP from a proxy, as Studio's server build has.** Dropped with the other Studio-specific parts (#1).
3. **Trusted Types, as argus-lightbox has.** Not used: Next's own runtime assigns plain strings to sinks, and only a
   pass-through policy would let them through, "which protects nothing" (`csp.mjs` header).

## Decision

- `web/next.config.ts` sets `output: "export"`. No server build, route handlers, middleware, `headers()` or
  `redirects()` in the config, and no runtime config. Redirects go in `web/public/_redirects`, headers in `csp.mjs`'s
  `HEADERS`, which is written to `out/_headers` (`CLAUDE.md` "Conventions & gotchas", Static export only).
- `npm run build` runs `scripts/csp.mjs` after the export. Each page gets a `<meta http-equiv>` CSP that lists the
  sha256 of exactly the inline scripts and `<style>` elements it shipped with. JSON-LD is written into the page first
  and hashed with the rest (#1; #83; `csp.mjs` header).
- The only script the site adds is the external theme script
  ([ADR-0007](0007-vendor-the-dragonhound-shared-layer-and-never-edit-it-here.md)). No `dangerouslySetInnerHTML`, no
  `rehype-raw`, no inline `<script>`, no remote images (`CLAUDE.md` "Conventions & gotchas", CSP).
- Imported docs render to React elements at build time with raw HTML skipped; a remote image is dropped and a repo
  image is served from the vendored copy (#9; `csp.mjs` header). `packageDocs.test.ts` "render without a style
  attribute, raw HTML, a script or a remote image, so the CSP needs nothing new" holds it (`INVARIANTS.md`).
- `check:overflow` loads every route in a browser and fails on a CSP violation or a console error
  (`INVARIANTS.md`, the 390 px row).
- One origin outside the site is allowed: `script-src` names the Cloudflare Web Analytics script, which Cloudflare
  adds to every page at the edge. It reports to the site's own origin, so `connect-src` stays `'self'` (#17).

## Consequences

- Good: an imported page cannot add a script, a style or a remote request, so a doc change upstream never needs a CSP
  change here (`INVARIANTS.md`, the imported-page row).
- Bad: a `<meta>` CSP cannot carry `frame-ancestors`, so that directive and the companion headers depend on the host
  reading `out/_headers` (`csp.mjs` header).
- Bad: `style` attributes are allowed (`style-src-attr 'unsafe-inline'`) for the tooltip's position (`csp.mjs` header).
- Bad: raw HTML in a package's doc, such as a `<details>` block, is not rendered (smk762/argus-studio#169, Approach 3:
  "Drop raw HTML blocks").
- `CLAUDE.md` said the CSP has "no third-party origins" after #17 made that untrue for the analytics script. It now
  names the one origin and points here (smk762/argus-handbook#94).

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#1 (static export, hashed CSP, `_headers`, `_redirects`; what was dropped from Studio).
- smk762/argus-handbook#9 (remote and repo images in imported docs).
- smk762/argus-handbook#17 (the Cloudflare Web Analytics script).
- smk762/argus-handbook#83 (JSON-LD, hashed into the page CSP).
- smk762/argus-studio#169, Approaches 3 and 4 (import transforms; CSP-neutral rendering).
- `web/scripts/csp.mjs` header comment and `HEADERS`; `web/next.config.ts`.
- `CLAUDE.md` "Conventions & gotchas" (Static export only; CSP is generated at build time); `INVARIANTS.md` (the
  imported-page and 390 px rows).
