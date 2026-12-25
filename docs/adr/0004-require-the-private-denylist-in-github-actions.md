---
status: proposed
date: 2026-11-17
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [opsec, ci, secrets]
---

# 0004. Require the private denylist in GitHub Actions, except on a pull request that gets no secrets

## Context and problem

Part of the opsec gate ([ADR-0003](0003-the-opsec-gate-refuses-and-never-redacts.md)) is a private list of terms. It is
supplied as the CI secret `DOCS_OPSEC_DENYLIST` and never committed (smk762/argus-studio#169, Approach 6; #1). A run
without the secret can only check the built-in patterns.

At first the gate passed without the list wherever the secret was missing, GitHub Actions included. An audit finding
reported it (#9, the "Opsec gate without the denylist" change).

## Decision drivers

- A missing secret in CI must fail, not pass quietly (#9).
- Other runners set `CI` but never had the secret, such as the auditor's validator, and must still be able to run the
  tests (#9; a6cc57c).
- GitHub gives a fork's or Dependabot's pull request no secrets, so a strict rule fails every such pull request (#9,
  "Heads-up"; #90).
- A denylist term must never appear in a log (`INVARIANTS.md`, the echo row; #70).

## Considered options

1. **Require the list only where `GITHUB_ACTIONS=true`, which is where the secret lives.** Chosen in #9.
2. **Require it on any runner that sets `CI`.** Rejected: such a runner may never have had the secret (#9; a6cc57c).
3. **Let a fork's or Dependabot's pull request fail, and have a maintainer run the checks with the secret.** The first
   position (#9, "Heads-up"). Replaced in #90 after it failed every such pull request: those two kinds warn and check
   the built-in patterns, as argus-cull's `ci.yml` does.

## Decision

- `gateDenylist()` in `web/src/lib/docsOpsec.ts` throws in GitHub Actions when `DOCS_OPSEC_DENYLIST` is unset or
  empty. The one exception is `DOCS_OPSEC_NO_SECRETS=true`, which `ci.yml` sets only when the pull request comes from a
  fork or was opened by Dependabot (#9, #90).
- `ci.yml`'s `docs:check` step fails on an empty list before the check runs, with the same exception, where it warns
  (#90). The push to `dev` after a merge runs both again with the secret, and `deploy.yml` deploys only after that run
  passes (#90).
- `opsecFindings` and `imageOpsecFindings` take the denylist as a required argument and throw without one, so a caller
  cannot leave it out and pass (#56).
- A denylist hit is reported without the term. A term inside another rule's match (a path or an email) is reported as
  `<redacted: denylist entry #N>` (#70).
- Never commit the list or echo a term (`CLAUDE.md` "Conventions & gotchas", Opsec).
- A local run has no list and checks the built-in patterns only, so CI is the authoritative run (#7, #36, #47).

`INVARIANTS.md` names the tests: `docsOpsec.test.ts` "refuses to run without the denylist in GitHub Actions", "runs on
the built-in patterns alone only when ci.yml says the pull request gets no secrets", "refuses to run without a
denylist", "reports a denylist hit without echoing the term"; and `ciDenylist.test.ts`, which runs the workflow step's
own script.

## Consequences

- Good: a deleted or empty secret fails CI on `dev` instead of publishing unchecked pages (#9, #90).
- Bad: a fork's or Dependabot's pull request is checked against the built-in patterns only. The first run against the
  private list is the push to `dev` after the merge (#90).
- Bad: the agent account works from a fork, because how the secret should be stored for it is not decided (#88, the
  last item). Its pull requests are therefore in the weaker case above.
- Note: #90 carried `no-adr`, as it follows argus-cull's existing rule. This record is where the rule is written down
  for this repo.

## When to revisit

When #88 settles how `DOCS_OPSEC_DENYLIST` is stored. Not otherwise recorded.

## Sources

- smk762/argus-studio#169, Approach 6 (a denylist supplied as a CI secret, never committed).
- smk762/argus-handbook#1 ("Secrets needed").
- smk762/argus-handbook#9 and commit a6cc57c (required in GitHub Actions, not on any CI runner).
- smk762/argus-handbook#56 (the denylist as a required argument).
- smk762/argus-handbook#70 (a term inside another rule's match).
- smk762/argus-handbook#90 (the fork and Dependabot exception).
- smk762/argus-handbook#88 (repo settings; where the secret lives).
- smk762/argus-handbook#7, smk762/argus-handbook#36, smk762/argus-handbook#47 (local runs without the list).
- `CLAUDE.md` "Conventions & gotchas" (Opsec: refuse, never redact); `INVARIANTS.md` (the denylist rows).
