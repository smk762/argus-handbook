---
status: proposed
date: 2026-11-30
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [deploy, cloudflare]
---

# 0009. Deploy staging from `dev` and production from a release tag, through argus-ci's `pages-deploy`

## Context and problem

The site first deployed with its own workflow: every `dev` commit that passed CI went to production, and the workflow
created the Pages project if it was missing and ran its own smoke check (#1). The suite then made one deploy standard
for its hosted sites, the `pages-deploy` action
([argus-ci ADR-0007](https://github.com/smk762/argus-ci/blob/dev/docs/adr/0007-demos-deploy-through-pages-deploy-production-from-release-tags.md)).
This record covers only how this repo adopted it.

## Decision drivers

- The suite's standard is `prod-from: tag` (smk762/argus-ci#47, cited by #51).
- Nothing else in this repo runs on a `v*` tag, so a tag only deploys the site (#51).

## Considered options

1. **`pages-deploy` with `prod-from: tag`: a `v*` tag is production, `dev` is staging.** Chosen in #51.
2. **`pages-deploy` with `prod-from: dev`: every `dev` commit that passed CI is production.** Used from #45 until #51,
   so that the move onto the action changed nothing on the live site (#45).
3. **Keep this repo's own deploy workflow.** Replaced in #45. The suite's reasons are in argus-ci ADR-0007.

## Decision

- `.github/workflows/deploy.yml` calls argus-ci's `pages-deploy` with `prod-from: tag` (#51; `deploy.yml` header).
- A `dev` commit that passed CI on a push deploys to staging, `https://dev.argus-handbook.pages.dev`, which is
  `noindex`. A pull request's CI run never deploys (#45, #51).
- A `v*` release tag deploys production, the custom domain (#51).
- The deploy job runs in the `cloudflare-pages` environment, which holds the two Cloudflare secrets and allows only
  `dev` and `v*` tags. A manual run from any other ref is refused (#89).
- The custom domain is attached to the Pages project by hand, once. An agent session never creates or changes
  Cloudflare resources or secrets (#1, "Manual step"; `CLAUDE.md` "Deploy and release").
- Before a tag: move the `CHANGELOG.md` entries into a dated section and bump the version in `web/package.json` and
  `web/package-lock.json` (`CLAUDE.md` "Deploy and release").

Branches are [cortex ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md).

## Consequences

- Good: every `dev` commit that passes CI is served on staging, and the public site changes only on a tag (#51).
- Bad: a tag deploys the site but makes no GitHub Release; the first one was made by hand (#80).

### Later observations (backfilled 2026-12-25)

- Bad: production moves only with a release. `/llms.txt` merged on 2026-12-14 and still answered 404 on the public
  site five days later, with `dev` 124 commits ahead of the last tag (#81).
- Gap: `README.md` "Deploy" still described the earlier arrangement, a production deploy from every `dev` commit,
  until smk762/argus-handbook#92 corrected it.

## When to revisit

Not recorded.

## Sources

- smk762/argus-handbook#1 (the first deploy workflow; the manual step).
- smk762/argus-handbook#45 (onto `pages-deploy`, `prod-from: dev`).
- smk762/argus-handbook#51 (`prod-from: tag`).
- smk762/argus-handbook#89 (the `cloudflare-pages` environment).
- smk762/argus-handbook#80, smk762/argus-handbook#81 (no Release on a tag; production behind `dev`).
- smk762/argus-ci#46, smk762/argus-ci#47 (the standard), recorded in argus-ci ADR-0007.
- `.github/workflows/deploy.yml` header comment; `CLAUDE.md` "Deploy and release"; `README.md` "Deploy".
