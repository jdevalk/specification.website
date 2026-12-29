---
title: "NLWeb — conversational interface"
slug: nlweb
category: agent-readiness
summary: "NLWeb is an emerging convention for exposing a site as a conversational AI endpoint. A site answers natural-language questions at `/ask` with typed schema.org results, and can offer the same `ask` operation as an MCP tool. It defines no standard way to discover the endpoint."
status: optional
order: 87
appliesTo: [all]
relatedSlugs: [mcp-and-tool-discovery, agent-readiness-overview, structured-data-for-agents, link-headers]
updated: "2026-12-29T00:00:00.000Z"
sources:
  - title: "NLWeb Specification v0.55"
    url: "https://github.com/nlweb-ai/website/blob/main/NLWEBSPEC.md"
    publisher: "NLWeb project"
  - title: "nlweb-ai/NLWeb on GitHub"
    url: "https://github.com/nlweb-ai/NLWeb"
    publisher: "NLWeb project"
  - title: "NLWeb — REST API"
    url: "https://github.com/nlweb-ai/NLWeb/blob/main/docs/nlweb-rest-api.md"
    publisher: "NLWeb project"
  - title: "schema.org"
    url: "https://schema.org/"
    publisher: "schema.org"
---

## What it is

NLWeb is an open project, originally from Microsoft and now developed in its own `nlweb-ai` organisation, that lets any website expose a conversational query interface in a standard way. A site implements a small HTTP endpoint — by convention `/ask` — that accepts a natural-language query and returns a structured answer grounded in the site's own content, typically built from its [schema.org](https://schema.org/) data and embeddings of its pages.

The [specification](https://github.com/nlweb-ai/website/blob/main/NLWEBSPEC.md) (v0.55) defines the request and the response as JSON. The question goes in `query.text`:

```http
POST /ask HTTP/1.1
Content-Type: application/json

{
  "query": { "text": "vegetarian recipes with pumpkin" },
  "prefer": { "streaming": false, "mode": "list, summarize" }
}
```

```json
{
  "_meta": {
    "response_type": "answer",
    "response_format": "conversational_search",
    "version": "0.55"
  },
  "results": [
    { "@type": "SearchSummary", "text": "Two recipes use pumpkin and no meat." },
    { "@type": "Recipe", "name": "Pumpkin soup", "url": "https://example.com/pumpkin-soup" }
  ]
}
```

**The answer is a list of typed items, not a chatbot's paragraph.** A written summary is optional, and arrives as one more item in `results`.

**NLWeb does not say how an agent finds the endpoint.** Some sites and tools use `<link rel="nlweb" href="/ask">`, but neither the specification nor the project's reference implementation mentions it, and the relation is not in the [IANA registry](https://www.iana.org/assignments/link-relations/link-relations.xhtml). It costs one line and may help a tool that looks for it. Do not count on it.

This site does not ship it: agents can query the spec through [MCP](/spec/agent-readiness/mcp-and-tool-discovery/) and [keyword search](/spec/agent-readiness/search-for-agents/) instead.

## Why it matters

- **One endpoint per site, not per question.** NLWeb gives agents a single answerable surface instead of asking them to crawl, embed, and reason over every page themselves.
- **Grounded in your own content.** Answers come from the site's structured data and corpus. A site retains editorial control over what gets cited.
- **Composes with [MCP](/spec/agent-readiness/mcp-and-tool-discovery/).** The specification defines the same operation as an MCP tool named `ask`. Same logic, two transports.
- **Cheap to ship.** A static site with [structured data](/spec/agent-readiness/structured-data-for-agents/) and a small vector index can answer most factual questions about its own content without a chatbot UI.

The convention is still early and driven by a single project. Treat NLWeb as `optional` — recommended where the site already has the corpus to ground answers, skippable for small static sites.

## How to implement

- **Build the corpus.** Index your pages — embeddings of the body text, plus the [JSON-LD](/spec/agent-readiness/structured-data-for-agents/) you already publish. Many implementations use the same schema.org data they ship in `<head>` as the source of truth.
- **Expose `/ask`.** Accept a `POST` with the JSON body shown above, and return `_meta` and `results`. The [reference implementation](https://github.com/nlweb-ai/NLWeb/blob/main/docs/nlweb-rest-api.md) documents an older form, in which `query` is a plain string and streaming is on unless you turn it off. Test with the clients you want to support.
- **Stream only when asked.** The specification uses Server-Sent Events for clients that send `Accept: text/event-stream`.
- **Tell agents where it is.** Name the endpoint in [/llms.txt](/spec/agent-readiness/llms-txt/) and in your documentation. Add the `rel="nlweb"` link if you like, as an extra.
- **Mirror as an MCP tool.** If you already ship an [MCP server](/spec/agent-readiness/mcp-and-tool-discovery/), register a tool named `ask` that wraps the same endpoint. Agents that speak MCP but not NLWeb get the same capability.
- **Cite, always.** Give every item that points to a page a `url` (a summary item needs none), and use the optional `grounding` field for the sources behind it. Answers without citations train users (and agents) to mistrust the surface.

## Common mistakes

- Answering questions the site has no authority to answer. Scope `/ask` to your own corpus; refuse off-topic questions rather than guessing.
- Assuming agents will find `/ask` by themselves. Nothing in the protocol points them to it.
- Inventing your own response fields, such as `answer` and `sources`. A client reads `_meta` and `results`.
- Letting the index go stale. A grounded answer pulled from last quarter's corpus reads as a wrong answer, not a delayed one.
- Returning HTML. NLWeb is a machine interface; the response is JSON, or an event stream when the client asked for one. If you also want to render the answer in a UI, do it client-side from the JSON.

## Verification

- Send a question and check for a JSON body with `_meta.response_type` and a `results` array:

  ```sh
  curl -s https://example.com/ask -H 'Content-Type: application/json' \
    -d '{"query":{"text":"what do you do"},"prefer":{"streaming":false}}'
  ```

- Spot-check that the cited URLs exist and that the answer matches what is on them.
