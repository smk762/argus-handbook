# Architecture decision records

argus-handbook's own decisions, one per file, in the MADR format that
[cortex ADR-0001](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0001-record-architecture-decisions.md) sets
out. Suite-wide decisions live in [argus-cortex's `docs/adr/`](https://github.com/smk762/argus-cortex/tree/dev/docs/adr);
the handbook's records build on these:

- [cortex ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md):
  `dev` is the default branch; `main` only takes releases.
- [cortex ADR-0006](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0006-ci-through-argus-ci-reusable-workflows-pinned-at-v1.md):
  CI through argus-ci's reusable workflows, pinned at `@v1`.
- [cortex ADR-0008](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md):
  dragonhound.dev is the only public copy of the generated docs, and each package's own docs reach the public through
  this site's opsec gate.
- [argus-ci ADR-0007](https://github.com/smk762/argus-ci/blob/dev/docs/adr/0007-demos-deploy-through-pages-deploy-production-from-release-tags.md):
  hosted sites deploy through `pages-deploy`, production from release tags.

Start a new record from [`0000-template.md`](0000-template.md) with the next free number, and add it to this table. An
accepted ADR is never edited: a change of mind is a new ADR that supersedes it, and only the old one's `status` and
`superseded-by` change.

The records below were backfilled by an agent from `CLAUDE.md`, `INVARIANTS.md` and merged PRs (#52). They stay
`proposed` until a person accepts each one.

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-one-public-docs-site-for-the-suite-moved-out-of-studio.md) | Publish the suite's docs on one static site, moved out of Studio's `/docs` | proposed | 2026-11-14 |
| [0002](0002-import-package-docs-from-dev-through-an-allowlist-and-fix-them-upstream.md) | Import each package's docs from its `dev` branch through an allowlist, and fix them upstream | proposed | 2026-11-13 |
| [0003](0003-the-opsec-gate-refuses-and-never-redacts.md) | The opsec gate refuses a page and never redacts it | proposed | 2026-11-13 |
| [0004](0004-require-the-private-denylist-in-github-actions.md) | Require the private denylist in GitHub Actions, except on a pull request that gets no secrets | proposed | 2026-11-17 |
| [0005](0005-gate-published-images-and-their-metadata-and-fail-closed.md) | Gate published images and their metadata, and fail closed on what the parser can't read | proposed | 2026-12-04 |
| [0006](0006-static-export-only-with-a-build-time-hash-csp-and-no-raw-html.md) | Static export only, with a build-time hash CSP and no raw HTML | proposed | 2026-11-14 |
| [0007](0007-vendor-the-dragonhound-shared-layer-and-never-edit-it-here.md) | Vendor the Dragonhound shared layer, and never edit it here | proposed | 2026-11-14 |
| [0008](0008-record-other-repos-links-into-the-site-and-check-them-after-the-build.md) | Record other repos' links into the site, and check them after the build | proposed | 2026-11-14 |
| [0009](0009-deploy-staging-from-dev-and-production-from-a-release-tag.md) | Deploy staging from `dev` and production from a release tag, through argus-ci's `pages-deploy` | proposed | 2026-11-30 |
| [0010](0010-enforced-rules-live-in-invariants-md-and-claude-md-keeps-the-rest.md) | Rules a check enforces live in `INVARIANTS.md`; `CLAUDE.md` keeps only what no check catches | proposed | 2026-12-04 |

`0000-template.md` is cortex's template, not a decision; its link to ADR-0001 points at cortex's record.
