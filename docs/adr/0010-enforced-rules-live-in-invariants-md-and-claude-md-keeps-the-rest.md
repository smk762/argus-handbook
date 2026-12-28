---
status: proposed
date: 2026-12-04
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, agents, checks]
---

# 0010. Rules a check enforces live in `INVARIANTS.md`; `CLAUDE.md` keeps only what no check catches

## Context and problem

`CLAUDE.md` had grown to 13,263 bytes, over argus-ci's 10,000-byte budget. It mixed three things: rules a test or CI
job already enforced, rules that rest on judgment, and a file-by-file layout that restated the code and its header
comments (#54).

## Decision drivers

- argus-ci's size budget for `CLAUDE.md` (#54).
- The same split had been made in other suite repos (#54).
- A rule whose prose does not name its check is treated as unenforced by the auditor's prose-rules classifier (#57).

## Considered options

1. **Split by enforcement: one table of "never" rows, each with the check that catches it, and a short `CLAUDE.md`
   for the rest.** Chosen in #54.

No other option is recorded.

## Decision

- `INVARIANTS.md` is one `| Never | Enforced by |` table. Each row names its test, script or CI job, so a failing
  check names its row: fix the change, not the check. A new check adds a row (#54; `INVARIANTS.md` introduction).
- `CLAUDE.md` holds only what no check catches. A rule no check covers stays there until one does (`CLAUDE.md`
  opening paragraph; `INVARIANTS.md` introduction).
- How a part works is in its module's header comment, not in `CLAUDE.md`. Human-facing usage is in `README.md`
  (`CLAUDE.md` opening paragraph; #54, "Docstrings" and "Deleted").
- A rule in `CLAUDE.md` that does have a check cites it with "Enforced by", as the `web/vendor/dh/` rule does (#57).

## Consequences

- Good: `CLAUDE.md` fell to 6,823 bytes, under the budget (#54).
- Good: the rules with no check are now listed as such: never papering over an opsec hit, React never writing the
  theme, no Cloudflare changes from an agent (#54, "Gap rows kept"). The `/wiki/` rule has had a check since #105.
  The branch rules have had a check since #111 (`branch-rules.yml`).
- A row is only as true as its citation. Each was first opened by hand (#54); `invariants.test.ts` now checks that
  every cited test, script, workflow and job exists.
- The split left one conflict for a person: the Branches text described a production deploy from `dev` after
  `deploy.yml` had moved to release tags (#54, "Conflict left for a person"). `CLAUDE.md` "Branches" now says
  production deploys from a release tag.

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#54 (the split, what moved where, the sizes).
- smk762/argus-handbook#57 (a rule in `CLAUDE.md` cites its check).
- `CLAUDE.md` opening paragraph; `INVARIANTS.md` introduction.
