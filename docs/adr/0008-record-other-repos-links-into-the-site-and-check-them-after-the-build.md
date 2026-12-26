---
status: proposed
date: 2026-11-14
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [links, ci]
---

# 0008. Record other repos' links into the site, and check them after the build

## Context and problem

Other repos link into the handbook by page and `#anchor`: Studio's captioning concept pages, Studio's redirects from
its old `/docs/setup` and `/docs/packages` paths, and the UI READMEs that link their row of "what to run for which UI"
(#3). Some of the anchors are headings in imported docs, which change when a package changes
([ADR-0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md)). Nothing checked them: "A
docs sync that renamed a heading would break them silently" (#3).

## Decision drivers

- Nothing checked the pages and anchors other repos link to (#3).

## Considered options

1. **A committed list of the pages and anchors other repos link to, checked against the built site.** Chosen in #3.

No other option is recorded.

## Decision

- `web/schema/inbound.json` is the contract: each path or `#anchor` with the repos that link it. Add a line when
  another repo starts linking a page or anchor; remove one only after every repo that links it has changed
  (`inbound.json` `$comment`).
- `web/scripts/check-inbound.mjs` (`npm run check:inbound`) checks each entry against `out/`: the page must exist, and
  the anchor must be an element id on it (#3).
- `ci.yml` runs it in the `static-overflow` job, right after `npm run build` (#3; `INVARIANTS.md`, the inbound row).

Links inside the site are a separate check, in `packageDocs.test.ts` (`INVARIANTS.md`, the in-site link row).

## Consequences

- Good: a renamed heading or a moved page fails naming the anchor and the repo that links it (#3).
- Bad: the list is kept by hand. It was built by searching every suite repo's default branch once (#3), and a link
  added in another repo later is not covered until someone adds its line (`inbound.json` `$comment`).
- Bad: a PR the daily sync job opens does not trigger `ci.yml` until a person reopens it or pushes to it
  (`docs-drift.yml` header and steps). #3 expected a drift PR to run CI. The job did not run this check either until
  #105; it now builds the site and runs it before it opens the PR.

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#3 (the list, the check, and where CI runs it).
- `web/schema/inbound.json` `$comment`; `web/scripts/check-inbound.mjs` header comment.
- `.github/workflows/docs-drift.yml` header comment and steps.
- `INVARIANTS.md` (the inbound and in-site link rows).
