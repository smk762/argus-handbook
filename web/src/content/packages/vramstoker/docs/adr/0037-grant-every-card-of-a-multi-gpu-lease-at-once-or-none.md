---
status: proposed
date: 2026-12-28
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [leases, scheduling, admission, wire]
---

# 0037. Grant every card of a multi-GPU lease at once, or none

## Context and problem

A lease covers one GPU: a grant names one `node` and one `device`, and a node is one card. Training across cards, or an
inference server split over them, needs several cards at the same moment (#367). A job can take one lease per card, but
two jobs that do so in opposite order each hold the card the other waits for, and neither starts. The 0.9.0 broker did
this against simulated cards (#370).

The queue already holds memory back for a waiting lease, with no time limit (`LeaseBook._reserve`). For one card that
costs little, since the card it waits for is busy. A lease waiting for two cards can keep a free one idle for as long as
the other is busy.

## Decision drivers

- No lease may hold part of what it needs while it waits for the rest (#367, #370).
- An older broker must refuse such a request, not misread it. `LeaseRequest` ignores fields it does not know: 0.9.0
  answers a top-level `gpus: 2` by granting one card. `GpuConstraints` forbids them: `constraints.gpus: 2` gets a 422,
  which cortex's client raises instead of falling back.
- Clients that read `node` and `device` keep working ([ADR-0016](0016-outside-clients-read-a-versioned-surface.md)).
- vramstoker reserves cards; the engine splits the model ([ADR-0001](0001-decide-where-gpu-work-runs-never-run-it.md)).

## Considered options

1. **One lease for several cards of one machine, granted all at once, holding a free card back for a limited time.**
2. **One lease per card, always taken in the same order.** Prevents the deadlock only if every client follows the order,
   and a waiting job still holds cards it cannot use.
3. **A group id that ties single-card leases together.** Old replies stay as they are, but heartbeat, expiry, yield and
   release then need rules for a group that is only partly alive.
4. **Hold a free card back without a limit**, as the queue does now. The large job always gets its turn, but one long
   job on the other card keeps the free one idle throughout.
5. **Never hold a card back.** No card idles, but a steady flow of small jobs can keep the large one waiting for ever.

## Decision

**Request.** `constraints` gains `gpus` (how many cards, default 1) and `nodes` (exactly these cards). `vram_mb` and
`model_mb` are per card, and `min_cc` and `bf16` apply to each. The cards are always on one machine: nodes that share an
`agent_url`. They need not be the same model. In this version the target must be `in-process`.

**Reply.** `LeaseStatus` and `LeaseRecord` gain `nodes` and `devices`, in the same order. `node` and `device` stay, and
name the first. These are minor versions of `lease_version` and `read_surface_version`. `GET /leases?node=` matches any
card of the lease.

**Grant.** One pass of the queue grants the lease on every card, or on none. It has one heartbeat, expiry, yield request
and release, which cover all its cards, and GPU activity on any of them counts as work.

**Eviction.** Nothing is evicted until every card in the chosen set either has room or has an eviction plan. If an
eviction then fails, what was already freed stays free, held under the rule below, and the lease stays `queued`.
Leases are asked to yield ([ADR-0022](0022-ask-lower-classes-to-yield-and-end-them-after-a-grace.md)) only where that
would complete the whole set.

**Holding back.** The lease keeps the set of cards it waits for, so the hold does not move about. A card in that set
that has room is held for it for at most `multi_gpu_hold_s` (proposed: 900 s). The card is then open to other leases for
the same time, and the hold starts again. `0` never holds. Single-card leases reserve as they do now.

**Refusals.** A request for more cards than any machine has, or for more memory than its cards could ever give, is
`refused` with the reason. It is not granted without a node, as an unplaceable single-card request is today: the caller
would take that for permission to use the cards.

**Restart.** A `resume` names its cards in `constraints.nodes`, which cortex's client fills from the grant. Without them
the broker would guess, and could book the lease against the wrong cards.

**Admission modes.** `observe` grants at once, as ever. `fits` is true only if every card had room, and
`admissible_mb` is the smallest of them. The log says how long `enforce` would have held a free card back
([ADR-0002](0002-every-action-ships-report-only-first.md)).

**Order of work.** argus-cortex first: the fields, `nodes` and `devices` on the client's lease handle, the resume, and a
fallback that locks every card in index order or none. Then the broker, then the dashboard, which must show the lease on
each of its cards.

## Consequences

- Good: two multi-GPU jobs cannot deadlock over cards, provided each asks for all it needs in one lease.
- Good: an old broker or an old client fails with an error, or never meets the new fields.
- Bad: a job that already holds a lease and asks for another can still deadlock. The docs must say to ask once.
- Bad: a held card sits idle for up to `multi_gpu_hold_s` at a time.
- Bad: no guarantee against starvation. Long jobs that start in each open period can keep a large one waiting.
- Bad: the hold time is a guess until `observe` logs from real multi-GPU use exist.
- Bad: a server that spans cards is still listed under one node, and its memory elsewhere is an unclaimed `process`
  that admission cannot evict (#370). A multi-GPU lease waits for it. Letting a service name several nodes needs its own
  record.
- Bad: jobs across several machines are not covered.

## When to revisit

Build it once a user confirms they run jobs that span cards (#367). Reopen it if `observe` logs show free cards held for
long, if large jobs starve, or if someone needs cards on several machines in one lease.

## Sources

- smk762/vramstoker#367 (the problem and questions), #370 (the deadlock, seen with simulated cards), #385 (eviction
  confirmed on every card a server spans).
- `src/vramstoker/broker/leases.py`: `_admit`, `_reserve`, `_resume`; `DESIGN.md` "Scheduling".
- argus-cortex `src/argus_cortex/gpu_wire.py` (`LeaseRequest`, `GpuConstraints`, `LeaseStatus`) and `gpu_broker.py`
  ("Fails open").
