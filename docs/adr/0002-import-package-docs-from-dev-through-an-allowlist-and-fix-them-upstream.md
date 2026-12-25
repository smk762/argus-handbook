---
status: proposed
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, import, packages]
---

# 0002. Import each package's docs from its `dev` branch through an allowlist, and fix them upstream

## Context and problem

`/packages/` shows every package's README, `docs/*.md` pages and ADRs. Those files are written and reviewed in the
package's own repo. A copy kept by hand here would go stale, and a copy edited here would no longer be the package's
file (smk762/argus-studio#169, Approach 1).

The import was designed for Studio (smk762/argus-studio#170), ported from argus-cull's curator import
(smk762/argus-cull#63) and moved here with the site (#1; `web/scripts/package-docs.mjs` header).

## Decision drivers

- "The package repo stays the source of truth. No UI hand-copies package docs" (smk762/argus-studio#169, Approach 1).
- Docs track the tip of `dev`: "Nothing is pinned to an old release" (smk762/argus-studio#169, "Conventions").
- A build needs no network: the docs are committed here (`web/scripts/package-docs.mjs` header).
- Agent and planning files and lab notebooks are never published (smk762/argus-studio#169, Approach 6).

## Considered options

1. **Import an explicit allowlist of files at each package's `dev` HEAD, commit them, and record the commit and a
   sha256 per file.** Chosen (smk762/argus-studio#169, Approaches 1 and 2; #1).
2. **Hold a package's docs at a release tag.** Rejected: "a UI never holds a package at an old tag"
   (smk762/argus-studio#169, Approach 1).
3. **Publish the import script as a shared package.** Rejected in the epic: the script is copied per repo "because the
   UIs run on different stacks" (smk762/argus-studio#169, Approach 3).

## Decision

- `PACKAGES` in `web/scripts/package-docs-lib.mjs` is the allowlist: per package, its README, its `docs/*.md` pages
  and a top-level design doc where it keeps one. Agent and planning files (`CLAUDE.md`, `AGENTS.md`, `TODO.md`,
  anything under `.claude`) and lab notebooks are never on it; `packageDocs.test.ts` "never imports agent, planning or
  notebook files" holds that (`INVARIANTS.md`). To add or drop a page, change the allowlist and pull (`CLAUDE.md`
  "Conventions & gotchas").
- `npm run docs:pull` fetches each file at the package's `dev` HEAD, writes pages to `web/src/content/packages/<short>/`
  and the images they show to `web/public/package-docs/<short>/`, and records the commit, the version at it and a
  sha256 per file in `web/schema/docs.json` (#1; `package-docs.mjs` header).
- `npm run docs:check` runs offline in `ci.yml` and fails on any byte that no longer matches the record. So the copies
  are never edited here: a wrong or stale page is fixed in the package's `dev` branch and pulled again
  (`INVARIANTS.md`, the first row; `CLAUDE.md` "Conventions & gotchas").
- `docs-drift.yml` runs daily. When a package's `dev` has moved it pulls, runs the checks and opens or updates one PR
  from `chore/docs-sync`; when the pull is refused it opens an issue instead (`docs-drift.yml` header; #6).
- A package's ADRs come without an allowlist entry: the `docs/adr/README.md` index and every numbered `NNNN-*.md`,
  never `0000-template.md`. Each ADR's status, date, supersedes and superseded-by are recorded from its front matter
  (#46, #47).
- The write is all or nothing: every folder is staged beside its place and swapped in, the record last, and any error
  puts back what was there (#62). A `held` file that is gone at the commit is skipped; an allowlisted one must exist
  (#71).

Every fetched file passes the opsec gate before anything is written:
[ADR-0003](0003-the-opsec-gate-refuses-and-never-redacts.md).

## Consequences

- Good: a heading renamed upstream fails the tests on the sync, not a reader's link (`INVARIANTS.md`, the in-site link
  row).
- Good: a new ADR in a package is picked up by the daily sync with no change here (#47).
- Bad: one refused file in any package stops the sync for every package until it is fixed upstream or held (#6, #8,
  #61).
- Bad: a PR opened by the drift job does not trigger `ci.yml`. The job runs `docs:check`, lint, typecheck and the
  tests itself before opening it; CI's own jobs run only after a person reopens the PR or pushes to it
  (`docs-drift.yml` header).

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#169 ("Conventions"; Approaches 1, 2, 3 and 6), smk762/argus-studio#170 (the import as designed
  for Studio).
- smk762/argus-cull#63 (the curator import it was ported from).
- smk762/argus-handbook#1 (the import moved here).
- smk762/argus-handbook#46, smk762/argus-handbook#47 (ADRs imported).
- smk762/argus-handbook#62 (all-or-nothing write), smk762/argus-handbook#71 (a missing held file).
- smk762/argus-handbook#6, smk762/argus-handbook#8, smk762/argus-handbook#61 (blocked syncs).
- `web/scripts/package-docs.mjs` and `web/scripts/package-docs-lib.mjs` header comments;
  `.github/workflows/docs-drift.yml` header.
- `CLAUDE.md` "Conventions & gotchas" (Imported docs are fixed upstream); `INVARIANTS.md` (the imported-doc, agent-file,
  ADR-template and in-site link rows).
