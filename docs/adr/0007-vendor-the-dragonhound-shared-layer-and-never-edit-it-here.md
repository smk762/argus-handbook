---
status: proposed
date: 2026-11-14
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [theme, vendoring]
---

# 0007. Vendor the Dragonhound shared layer, and never edit it here

## Context and problem

The site's light and dark themes, tokens and theme script come from the Dragonhound shared layer, which is written
upstream and published with a manifest at `https://dragonhound.dev/brand/v1/manifest.json` (#1; `ci.yml`, job
`dh-shared`). The copy here came with the site from argus-studio, "unedited" (#1).

## Decision drivers

- Not recorded beyond the rule itself: the files "must not be edited here" (`ci.yml`, job `dh-shared`).

## Considered options

1. **Vendor the layer under `web/vendor/dh/`, check it against the published manifest in CI, and send fixes
   upstream.** Chosen in #1.

No other option is recorded.

## Decision

- `web/vendor/dh/` holds the vendored files, written by the layer's own `sync-shared.mjs` and recorded in
  `.dh-shared.json` at the repo root (#1). Never edit them (`CLAUDE.md` "Conventions & gotchas").
- `ci.yml` job `dh-shared` runs `sync-shared.mjs --check` against the published manifest. It fails when a vendored
  file changed locally or no longer matches the manifest. A newer upstream version is only a warning, to be re-synced
  in its own PR (`ci.yml`, job `dh-shared`; `INVARIANTS.md`).
- `web/public/dh-theme.js` is a copy of the vendored theme script, served unchanged: `dhShared.test.ts` "serves the
  vendored theme script unchanged" (`INVARIANTS.md`). It is the only script the site adds
  ([ADR-0006](0006-static-export-only-with-a-build-time-hash-csp-and-no-raw-html.md)).
- A fix goes upstream. Then re-sync with upstream's `sync-shared.mjs` and re-copy `dh-theme.js` to `web/public/`
  (`CLAUDE.md` "Conventions & gotchas").
- `globals.css` overrides only the accent and the stage inks. React never writes the theme: the theme script owns it
  (`CLAUDE.md` "Conventions & gotchas", Theme).

## Consequences

- Good: a bug in the theme script was fixed by re-vendoring the upstream release that had already fixed it, with a
  test that runs the served script, and no hand edit (#11).
- Bad: a finding in a vendored file cannot be fixed in this repo. Three audit findings in the theme script were sent
  upstream instead (#9).
- Bad: a re-sync brings every upstream change since the last one, not only the fix wanted (#11: "the other 1.2.x
  changes").
- Note: the rule had a check from the start, but `CLAUDE.md` did not name it until #57.

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#1 (the vendored layer, dh-shared 1.2.1, and the `dh-shared` check).
- smk762/argus-handbook#9 (theme script findings sent upstream).
- smk762/argus-handbook#11 (re-sync to 1.2.10).
- smk762/argus-handbook#57 (`CLAUDE.md` names the check).
- `.github/workflows/ci.yml`, job `dh-shared` and its comment.
- `CLAUDE.md` "Conventions & gotchas" (Theme; Never edit `web/vendor/dh/`); `INVARIANTS.md` (the `web/vendor/dh/` and
  `dh-theme.js` rows).
