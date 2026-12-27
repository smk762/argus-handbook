---
status: proposed
date: 2026-11-14
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, site, routes]
---

# 0001. Publish the suite's docs on one static site, moved out of Studio's `/docs`

## Context and problem

The suite's public docs started inside argus-studio. Its `/docs` held the hand-written captioning concept pages, then
gained "Setup and services" (smk762/argus-studio#172) and a "Packages" section imported from each package's repo
(smk762/argus-studio#170), both under the epic that puts package docs in every demo UI (smk762/argus-studio#169).

On 2026-11-14 the pages that cover the whole suite were moved to this repo and served from their own host (#1), and
Studio removed its copies and redirected the old paths (smk762/argus-studio#203). Why they were moved out of Studio is
not recorded.

## Decision drivers

- Not recorded. #1 and smk762/argus-studio#203 describe what moved, not why.

## Considered options

1. **One site for the suite-wide pages, in its own repo and on its own host.** Chosen in #1.
2. **Keep the Packages section in Studio's `/docs`.** This was the plan in smk762/argus-studio#170, which was closed as
   not planned: "package docs live in argus-handbook" (smk762/argus-studio#169, checklist). The reason is not recorded.

## Decision

- This repo is the public docs site for the suite, served at https://docs.dragonhound.dev from the Cloudflare Pages
  project `argus-handbook` (#1; `CLAUDE.md` "What this is").
- `/` says what the suite is. `/setup/…` holds the hand-written setup pages, one per external service under
  `/setup/services/<id>`. `/packages/…` holds each package's imported docs
  ([ADR-0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md)). Routes have no `/docs`
  prefix (#1, "Route map").
- Studio keeps only its captioning concept pages (`/docs/captioning/*`). The handbook links to them, and to Studio's
  tools, with absolute `https://studio.dragonhound.dev/…` links (#1; `CLAUDE.md` "Conventions & gotchas", Links).
- `web/public/_redirects` sends the old `/docs/setup/*` and `/docs/packages/*` paths to the new routes (#1).
- `/wiki/` is reserved for the DeepWiki export (smk762/ai-code-auditor#8, section 3) and has no page yet. No other
  page goes under `/wiki/` (#1, "Route map"; `CLAUDE.md` "What this is"). The rules for that export are
  [cortex ADR-0008](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md).
- A new service page is an entry in `web/src/content/services.ts` and a page with `<ServiceFacts id="<id>" />`;
  `services.test.ts` fails when either is missing (`CLAUDE.md` "Conventions & gotchas"; `INVARIANTS.md`, the service
  row).

## Consequences

- Good: Studio's old links keep working. Its `/docs/setup/*` and `/docs/packages/*` paths answer 301 to this site
  (smk762/argus-studio#203).
- Bad: other repos now link into this site by page and heading, and nothing checked those links at first (#3). That
  check is [ADR-0008](0008-record-other-repos-links-into-the-site-and-check-them-after-the-build.md).
- Bad: the custom domain had to be attached to the Pages project by hand, once (#1, "Manual step").
- `/wiki/` was a reservation only, with no check that no other page is put there (#54, "Gap rows kept").
  `sitemap.test.ts` now checks it (`INVARIANTS.md`, the `/wiki/` row; #105).

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#1 (the site, what moved from Studio, the route map, the manual step).
- smk762/argus-handbook#3 (other repos' links into the site).
- smk762/argus-handbook#54 (which rules have no check).
- smk762/argus-studio#169 (the epic), smk762/argus-studio#170, smk762/argus-studio#172 (the sections as built in
  Studio), smk762/argus-studio#203 (Studio hands them over and redirects).
- smk762/ai-code-auditor#8, section 3 (the DeepWiki export), as cited by `CLAUDE.md`.
- `CLAUDE.md` "What this is"; "Conventions & gotchas" (Links, A new service page).
- `INVARIANTS.md` (the service row).
