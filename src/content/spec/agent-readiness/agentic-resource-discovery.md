---
title: "Agentic Resource Discovery (ARD)"
slug: agentic-resource-discovery
category: agent-readiness
summary: "Publish an AI Catalog at /.well-known/ai-catalog.json listing the agent capabilities your domain offers — MCP servers, A2A agents — so registries and agents can find and trust them from one fetch."
status: optional
order: 86
appliesTo: [all]
relatedSlugs: [dns-aid, mcp-and-tool-discovery, a2a-agent-cards, agent-skills-discovery, okf-bundle, link-headers, well-known-overview, agent-name-service]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Agentic Resource Discovery Specification"
    url: "https://agenticresourcediscovery.org/spec/"
    publisher: "ARD Project (Linux Foundation)"
  - title: "AI Catalog v0.9 (Release Candidate for v1.0)"
    url: "https://github.com/Agent-Card/ai-catalog/blob/main/specification/ai-catalog.md"
    publisher: "AI Catalog project (Linux Foundation)"
  - title: "RFC 8141 — Uniform Resource Names (URNs)"
    url: "https://www.rfc-editor.org/rfc/rfc8141"
    publisher: "IETF"
  - title: "Announcing the Agentic Resource Discovery specification"
    url: "https://developers.googleblog.com/announcing-the-agentic-resource-discovery-specification/"
    publisher: "Google"
---

## What it is

Agentic Resource Discovery (ARD) is a discovery layer — not a runtime — that lets a domain advertise which agent capabilities it offers and how to verify them. Version 1.0 was released on 17 December 2026. It builds on the **AI Catalog** format, which is still a release candidate (v0.9).

The core is a JSON document at `/.well-known/ai-catalog.json`. Each item in `entries[]` has an `identifier`, a media `type`, and exactly one of `url` (a link to the real artefact) or `data` (the artefact inline). The media types tie ARD to the rest of the agent-readiness graph:

| Media type | Points at |
|---|---|
| `application/mcp-server-card+json` | An [MCP server card](/spec/agent-readiness/mcp-and-tool-discovery/) |
| `application/a2a-agent-card+json` | An [A2A agent card](/spec/agent-readiness/a2a-agent-cards/) |
| `application/agent-skills+md`, `+zip`, `+gzip`, `+json` | An [Agent Skill](/spec/agent-readiness/agent-skills-discovery/) |
| `application/ai-catalog+json` | A nested catalogue |

**You do not need to move to `ard.json`.** ARD v0.91 required clients to fetch `/.well-known/ard.json` and called `ai-catalog.json` its predecessor. Version 1.0 reversed that. Clients must now fetch both paths and honour both `rel="ai-catalog"` and `rel="ard"`. A new publisher should use `ai-catalog.json`; one already on `ard.json` needs no change.

Three other mechanisms can point at the document: a `<link rel="ai-catalog">`, which also works as an HTTP `Link` header; an `Agentmap:` line in `robots.txt`; and DNS service-binding records under the `_agents` label that [DNS-AID](/spec/agent-readiness/dns-aid/) also uses. The v1.0 examples name these `_entries._agents.example.com` for a document and `_search._agents.example.com` for a search service.

## Why it matters

- **One fetch, typed answer.** Instead of guessing at well-known paths one by one, an agent reads a single document that names every capability and its media type.
- **Search by intent.** Registries crawl published catalogues and match entries against what a user asked for. They build that index from `representativeQueries`, so an entry without them is a valid listing that search will not find.

Adoption is early. A [measurement cited by the ARD project](https://github.com/ards-project/ard-spec/blob/main/adr/0016-well-known-document-is-a-catalog-document.md) found 44 of 2,837 hosts serving a catalogue at either path on 4 November 2026.

## How to implement

Publish the document as `application/ai-catalog+json`, with one entry for each capability you actually run:

```json
{
  "specVersion": "0.9",
  "host": { "displayName": "Example", "identifier": "example.com" },
  "entries": [
    {
      "identifier": "urn:air:example.com:weather:mcp",
      "displayName": "Weather server",
      "type": "application/mcp-server-card+json",
      "url": "https://example.com/mcp/server-card",
      "representativeQueries": [
        "will it rain in Leeds tomorrow",
        "five-day forecast for Lisbon"
      ]
    }
  ]
}
```

- **`specVersion` is the version of the AI Catalog format, not of ARD.** Producers must state the version they implement, which is `0.9` until AI Catalog 1.0 is final.
- **Identifiers follow `urn:air:<publisher>:<name>[:<kind>]`.** The publisher is your full domain name. Use `/` inside the name for structure, because a fourth colon-separated part is invalid. Drafts used `urn:ai:`, but [RFC 8141](https://www.rfc-editor.org/rfc/rfc8141#section-5.1) requires a namespace identifier of more than two characters.
- **Write two to five `representativeQueries`** in the words a user would use.
- **Link to your existing cards** by `url` rather than copying them. If you set `version`, it must equal the version the card itself declares, so leaving it out avoids a mismatch.

Advertise the document with the link relation and the `Agentmap:` line.

### Sign it only if the key lives somewhere the catalogue doesn't

An entry can carry `trustManifests`, an array of signed claims about the artefact, and the catalogue as a whole can carry a `signature`. A manifest signature does not stop someone adding, removing or reordering entries. The catalogue signature covers every entry.

Neither helps if the key shares the catalogue's fate. The signing profile AI Catalog defines uses `did:web`, which resolves to `/.well-known/did.json` on the signer's domain. If that is the same origin, an attacker who can rewrite the catalogue can rewrite the key in the same breath and produce a document that verifies perfectly.

A signature earns its place when the key is resolvable **independently of the signed document**: pinned by the verifier, or served from infrastructure an origin compromise would not reach. It also helps when other parties republish your entries. Otherwise an unsigned catalogue over HTTPS makes the same guarantee with none of the machinery.

**This site publishes the catalogue unsigned, deliberately.** [`/.well-known/ai-catalog.json`](/.well-known/ai-catalog.json) lists our MCP server, A2A agent, [Agent Skill](/spec/agent-readiness/agent-skills-discovery/), and [OKF bundle](/spec/agent-readiness/okf-bundle/), advertised through the `Link` header, a `link rel`, `robots.txt`, and a DNS record. We used to sign it with a key served from this origin and removed that, because it folded to any compromise that could reach the catalogue.

## Common mistakes

- Following draft-era guides. `mediaType` is now `type` in both specifications, `trustManifest` is now the `trustManifests` array, `application/agentskill+zip` is now `application/agent-skills+zip`, and `urn:ai:` is now `urn:air:`.
- Giving an entry both `url` and `data`, or neither.
- Omitting `representativeQueries` and expecting to be found by search.
- Signing with a key served from the catalogue's own origin and treating the result as tamper-evidence.
- Listing aspirational capabilities. Only list what resolves.

## Verification

- `curl -s https://example.com/.well-known/ai-catalog.json | jq .` returns valid JSON with `specVersion` and `entries`.
- Every `identifier` starts with `urn:air:` and your own domain, and no two entries share one unless their `version` differs.
- Each entry `url` returns the kind of document its `type` names.
- The `Agentmap:` line is present in `robots.txt` and the `ai-catalog` relation is on the homepage response.
- If you serve both `ai-catalog.json` and `ard.json`, the two bodies are identical.
