---
title: "Search for agents (/.well-known/search)"
slug: search-for-agents
category: agent-readiness
summary: "Let agents search public pages with a GET request and follow the results to their sources. The Markdown response and agent:* discovery hints are an emerging convention. The search path is unregistered."
status: optional
order: 36
appliesTo: [all]
relatedSlugs: [markdown-source-endpoints, mcp-and-tool-discovery, llms-txt, well-known-overview, api-catalog, agent-readiness-overview]
updated: "2026-12-11T00:00:00.000Z"
sources:
  - title: "Search for Agents — discovery metadata and requests"
    url: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"
    publisher: "Cloudflare"
  - title: "Well-Known URIs registry"
    url: "https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml"
    publisher: "IANA"
  - title: "RFC 8615 — Well-Known Uniform Resource Identifiers"
    url: "https://www.rfc-editor.org/rfc/rfc8615"
    publisher: "IETF"
  - title: "RFC 10008 — The HTTP QUERY Method"
    url: "https://www.rfc-editor.org/rfc/rfc10008"
    publisher: "IETF"
---

## What it is

A site can give an agent a URL template for searching its public content. The agent substitutes URL-encoded keywords for `{query}` and gets a short list of sources in Markdown. The agent can then read the relevant pages and check their evidence.

Cloudflare documents this convention and [TNC publishes a working example](https://tnc.io/.well-known/search?q=llms.txt). As of 11 December 2026, IANA has no entry for `search` in the [well-known URI registry](https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml). A future registration could assign the path a different meaning. Use an ordinary URL you control if you have no clients that rely on this convention.

## Why it matters

A search box that runs entirely in JavaScript works well for a visitor. An HTTP client that fetches the same URL may see only an empty form. A search endpoint lets that client look up a term buried in the body of a page without downloading the whole collection or connecting to an [MCP server](/spec/agent-readiness/mcp-and-tool-discovery/).

## How to implement

Advertise the method, URL template and scope together in the HTML head. Use an absolute HTTPS URL so clients can resolve it even after extracting the metadata.

```html
<meta name="agent:endpoint" content="https://example.com/.well-known/search?q={query}">
<meta name="agent:method" content="GET">
<meta name="agent:instructions" content="Search public documentation by keyword. Results are in Markdown.">
<meta name="agent:documentation" content="https://example.com/docs/search/">
```

For [Markdown pages](/spec/agent-readiness/markdown-source-endpoints/), put the same fields under an `agent` key in YAML front matter. Give each match a descriptive title, a short extract or summary and an absolute link to the source. Serve the result as `text/markdown`. A relevance score describes the ordering within that search engine. It says nothing about the accuracy of a page.

**Try it here.** [Search for llms.txt](https://specification.website/.well-known/search?q=llms.txt) to see up to five results ranked by the same code as our MCP search tool. Each includes the checklist status and a link to the full Markdown source. Supply one `q` value of up to 200 characters and 12 keywords. This site accepts GET for searches. Some implementations also accept HTTP `QUERY` with the input in the request body. RFC 10008 defines that method independently of this path and result format.

## Common mistakes

- Including drafts or restricted material in a public index. Even a title or a short extract can disclose private information.
- Copying the query into Markdown where it could become a heading, link or instruction. Keep the response structure under the publisher's control.
- Putting secrets or personal details in a search URL. URLs can appear in history and request logs.
- Letting a cache ignore `q`. Two different searches can then return the same results.

## Verification

```sh
curl -iG https://specification.website/.well-known/search --data-urlencode 'q=content security policy'
```

Check for a `200` Markdown response and follow the first source link. Compare its content with the summary. Repeat with an unrelated query and check that the results change. On this site a valid search with no matches returns `200` with an explicit message, while an empty `q` returns `400`.
