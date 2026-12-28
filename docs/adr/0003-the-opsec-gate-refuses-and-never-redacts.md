---
status: proposed
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [opsec, docs]
---

# 0003. The opsec gate refuses a page and never redacts it

## Context and problem

Everything in this repo is published: the hand-written setup pages, and docs written in other repos and republished
here ([ADR-0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md)). Any of them could
name a real machine, an address on a private network, a home directory or a person. The first scheduled sync was
refused on nine lines in four packages (#6).

## Decision drivers

- Published docs must not contain private or link-local addresses, home-directory or server paths, email addresses, or
  a term on a private denylist (smk762/argus-studio#169, Approach 6).
- Docs that need a host use placeholders, with the real value in a local `.env` (smk762/argus-studio#169, Approach 6).
- The imported copies are held byte for byte to their record
  ([ADR-0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md)).

## Considered options

1. **A pattern gate that fails closed: one hit refuses the page, nothing is redacted, and the source is fixed.** Chosen
   (smk762/argus-studio#169, Approach 6; #1).
2. **Redact a hit in the copy.** Rejected: the import and the package's own CI "refuse (and never silently redact)"
   (smk762/argus-studio#169, Approach 6). The reason is not recorded.

## Decision

- `web/scripts/opsec.mjs` is the one set of rules. It refuses private, CGNAT and link-local IPv4 addresses, IPv6
  unique-local and link-local addresses, a named user's home directory, host mount points, email addresses outside the
  reserved example domains, and denylist terms. Loopback, documentation ranges and a bare `~/` pass (`opsec.mjs` header
  and `PATTERNS`).
- It has two callers. `docsOpsec.test.ts` "published docs opsec gate" reads the handbook's own files: every file under
  `web/src/app`, `web/src/content` and `web/public` except tests and fonts (#33, #55, #56). `docs:pull` and `docs:check`
  read every imported file (`INVARIANTS.md`, the published-page rows).
- `docs:pull` gates every fetched file before it writes anything. One hit in any package writes nothing, and the
  drift job opens an issue that lists each refusal as file, line and rule (`INVARIANTS.md`, the `docs:pull` row; #6).
- A hit is fixed at its source: here for a hand-written page, in the package's `dev` branch for an imported one. The
  alternative is to list the file under `held` for that package: it is not imported, its package page links it on
  GitHub, and `docs:pull` says when it passes again. Never edit the copy here to get past a hit (`CLAUDE.md`
  "Conventions & gotchas", Opsec; `package-docs-lib.mjs` header).
- Write hosts as `<GPU_HOST>`, `<LAN_HOST>` or `<AGENT_HOST>`, and paths as container paths (`/data/…`, `/models`).
  Loopback, compose service names, RFC 5737 addresses and RFC 2606 domains are fine (`CLAUDE.md` "Conventions &
  gotchas", Host placeholders).

The private denylist is [ADR-0004](0004-require-the-private-denylist-in-github-actions.md). Images are
[ADR-0005](0005-gate-published-images-and-their-metadata-and-fail-closed.md).

**2026-12-28:** the rules moved to argus-cortex's npm package, `@dragonhound/argus-cortex/opsec` (argus-cortex ADR-0021), which now also refuse
`/root/…`. `web/scripts/opsec.mjs` runs them and keeps only the reading of images and compressed files.

## Consequences

- Good: the first refusals were fixed in the packages with placeholders, in five repos, and not in the copies here
  (#7).
- Good: `held` let the site launch with two READMEs linked on GitHub, and they were imported once their paths were
  replaced upstream (#1, #2).
- Bad: one hit stops the sync for every package, so a package that is slow to fix it holds up the others (#6, #8;
  #61 is still open).
- Bad: the rules are patterns. There is no pattern for a host name, so a host name that is not on the denylist passes
  (`opsec.mjs` `PATTERNS`).
- Bad: the gate reads the files as they are now. Addresses removed from test fixtures in #21 stay in git history.
- Bad: a rule had to be widened after the fact more than once: every published file type (#33), a path after
  punctuation (#53), Windows home paths in any case (#55).

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#169, Approach 6 (what the gate refuses, refuse and never redact, the placeholders).
- smk762/argus-handbook#1 (the gate moved here; the two held READMEs), smk762/argus-handbook#2 (they are imported).
- smk762/argus-handbook#6, smk762/argus-handbook#8, smk762/argus-handbook#61 (refused syncs), smk762/argus-handbook#7
  (fixed upstream).
- smk762/argus-handbook#21 (test fixtures).
- smk762/argus-handbook#33, smk762/argus-handbook#53, smk762/argus-handbook#55, smk762/argus-handbook#56 (rules and
  coverage widened).
- `web/scripts/opsec.mjs` header and `PATTERNS`; `web/scripts/package-docs-lib.mjs` header (`held`).
- `CLAUDE.md` "Conventions & gotchas" (Opsec: refuse, never redact; Host placeholders); `INVARIANTS.md` (the
  published-page, `web/public` and `docs:pull` rows).
