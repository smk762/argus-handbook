---
status: accepted
date: 2026-12-28
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [security, network, secrets]
---

# 0036. No token goes over plain http outside a private network, unless its host is listed

## Context and problem

The broker, the agents and `vramstoker bench` sent their tokens to whatever URL they were given. With `http://` and a
public address or name, the token crosses networks nobody here controls in cleartext, and the agent token starts and
stops containers. The suite rule `credential-plain-http` found seven such places.

Elsewhere in the suite, argus-cortex's clients send a token over plain http only to this machine or to a host in
`ARGUS_PLAIN_HTTP_KEY_HOSTS`. vramstoker differs: it is made for several machines on one trusted network (SECURITY.md),
and its installer, its pairing command (ADR-0019) and self-announcing agents all use `http://` addresses there.

## Decision drivers

- An upgrade must not disconnect a working fleet on a private network.
- Joining a GPU machine must stay a paste (ADR-0019), with no list to edit on the broker for each one.
- The safe behaviour must be the default (as in ADR-0023), and a token that is held back must say so where the operator looks.

## Considered options

1. **Private networks as before; anywhere else only when listed.** Chosen.
2. **The suite's rule: every other machine must be listed.** Also covers someone listening on the local network. Rejected:
   every fleet would stop at the upgrade until the agents list the broker and the broker lists every agent and service.
3. **Warn now, refuse later.** Rejected: until then a token still goes anywhere, and private fleets would be warned for
   the setup the docs give them.

## Decision

- `outbound.py` is the only module that writes an `Authorization` header. It sends a token over `https://`, or over
  `http://` to loopback, a private address (RFC 1918, link-local, the shared space VPNs such as Tailscale use, IPv6
  unique local), a single-label name, or a name under the private suffixes of ADR-0023. The host is judged as written:
  nothing is resolved.
- Any other host must be in `ARGUS_PLAIN_HTTP_KEY_HOSTS` (`host` or `host:port`, comma-separated). argus-cortex reads
  that list itself, so unlike vramstoker's own settings it may also come from the suite file, or the broker's own
  `broker.env` (ADR-0011). It is one list for the suite, and what it allows is the operator's choice for that host.
- A read (a poll of an agent or a service) still goes out, without the token, and a refusal says why none was sent. A
  container action, an announcement and `vramstoker bench` are not sent at all.

## Consequences

- Good: a mistyped or public `http://` address no longer gives a token away.
- Good: fleets on private addresses or names need no change.
- Bad: a fleet reached by a public-style name over `http://`, a tailnet name (`*.ts.net`) included, must list its hosts or
  use https after the upgrade.
- Bad: on the private network tokens still cross in cleartext, as SECURITY.md says. Someone who can capture its traffic
  can take them.
- Bad: a single-label or `.lan` name is trusted to be private. Whoever controls the machine's DNS can point it elsewhere.

## When to revisit

When agents get a credential each (ADR-0019) or can serve https, which would make option 2 affordable. When the
argus-cortex pin reaches a release with `net.is_self_hosted_host`, check whether it can replace `outbound.is_private_host`.

## Sources

- argus-ci's `credential-plain-http` rule (argus-ci#164) and `argus_cortex.net.plaintext_credential_host`.
- `src/vramstoker/outbound.py`, `tests/test_outbound.py`.
