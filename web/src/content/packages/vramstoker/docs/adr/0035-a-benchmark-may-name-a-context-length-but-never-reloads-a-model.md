---
status: accepted
date: 2026-12-27
deciders: [smk762]
supersedes: []
superseded-by: []
amends: [32]  # a request may also name a context length
tags: [benchmark, leases, vram]
---

# 0035. A benchmark may name a context length, but never reloads a loaded model

## Context and problem

ADR-0032 fixed the workload and let a request name only a service and a model. A model that was not loaded always ran
with a 4096-token context. The VRAM a model takes grows with its context, so such a report cannot say whether the model
fits with the context people use, which is what the catalogue (#318, #325) is for.

## Considered options

1. **An optional context length, refused when the model is loaded with another one.** Chosen.
2. **Reload a loaded model with the context asked for.** Rejected: it interrupts whoever is using the model, undoes a pin,
   and leaves the next caller to reload it again.
3. **Always run a set of context lengths.** Rejected: it loads the model several times when one figure was wanted.

## Decision

`POST /bench` and `vramstoker bench` take an optional context length. It applies to a model that is not loaded. When the
model is loaded with another context the benchmark fails before it asks for a lease, and says to unload it first.

The lease asks for the memory the context takes, worked out from the model's own metadata (`POST /api/show`, a read that
loads nothing). A context longer than the model supports is refused. The prompt, the sampling and the output length stay
fixed, so the request still cannot submit other work.

## Consequences

- Good: one report per context length shows how a model's VRAM grows.
- Good: ADR-0032's promise holds: a benchmark reloads nothing.
- Bad: measuring several lengths means unloading the model between runs.
- Bad: the lease can ask for more than is used, for a model that caches less than the usual key and value per token.
