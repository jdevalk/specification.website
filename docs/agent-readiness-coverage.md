# Agent readiness coverage review

11 December 2026

I compared the 27 categories in [TNC’s map](https://tnc.io/map/) with the public specification. The useful unit for our checklist is an outcome a site owner can verify. TNC’s [category verdicts](https://tnc.io/for-agents/) describe product fit. A working implementation needs a separate test.

## What a site owner can check

| TNC categories                                                                    | Coverage and next test                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and credentials, policy and authorisation                                | Web Bot Auth and Agent Name Service cover identity. Auth.md and OAuth metadata cover registration and discovery. Check separately that a grant limits an action to the intended resource. [RFC 9396](https://www.rfc-editor.org/rfc/rfc9396) gives examples of fine-grained grants. |
| Discovery and registries, agent readiness and web standards, search and web data  | The API and AI catalogues, llms.txt, Markdown and MCP cover discovery and retrieval. The new HTTP search example lets a client reach a cited source in two GET requests.                                                                                                            |
| Browser and computer use, tools and integrations, agent-to-agent and marketplaces | Semantic HTML, keyboard access, WebMCP, MCP and A2A address the website side. Check that clients can complete the same public task using the advertised interface. Marketplace operations sit outside this test.                                                                    |
| Commerce and checkout, payments, human approval                                   | ACP and UCP cover capability discovery. The UCP page now tests a buyer handoff. A useful next test is a price change between review and completion. Verify that an earlier approval cannot authorise a higher total.                                                                |
| Observability and evaluations, dispute resolution                                 | Our MCP feedback tool returns an issue URL and documents uncertain retries. UCP order adjustments give a second example. Check that the user can retrieve the outcome after a lost response without submitting the action twice.                                                    |
| Security and guardrails, compliance and governance                                | Existing security and privacy pages cover transport and data handling. For tools that change state, test the server’s authorisation decision independently of the hints the agent sees.                                                                                             |
| Content licensing and pay-per-crawl, billing and metering                         | Content signals and TDMRep express publisher preferences. Charging and settling payments are separate operations. Look for an interoperable website-facing access flow before adding a billing check.                                                                               |

The other ten categories cover model gateways, orchestration, hosting, sandboxes, memory, communications, voice, scheduling, robotics and legal liability or insurance. These are service choices. Revisit individual protocols when they define a public website behaviour that readers can test.

## EntityMap and Schemamap

[TNC’s JSON file](https://tnc.io/entitymap.json) contained 134 entities with source passages when checked. [EntityMap v1.0](https://www.entitymap.org/spec/v1.0) requires a source passage for each entity and describes an HTML companion. Our [Schemamap](https://specification.website/schemamap.xml) links each resource to its existing JSON-LD. It cannot answer a request for all passages about one entity without further processing.

The Schemamap page now explains the distinction. I found a publisher and a validator, but could not verify an independent retrieval client using those passages. Before adding another export, try the same question with a named consumer against EntityMap and the existing [OKF bundle](https://specification.website/okf/index.md). Compare citation accuracy and the work needed to keep passages current.

## Worked example for TNC

On 11 December 2026, the [TNC homepage](https://tnc.io/) advertised `/index.md` as a Markdown alternate. Requesting the homepage with `Accept: text/markdown` returned HTTP 200, `Content-Type: text/markdown; charset=utf-8` and `Vary: Accept`. Its body matched the directly fetched Markdown byte for byte. Repeat the check with these commands, then use [our search](https://specification.website/.well-known/search?q=markdown%20source) to find the verification steps.

```sh
curl -fsS -H 'Accept: text/markdown' -D - https://tnc.io/ -o negotiated.md
curl -fsS https://tnc.io/index.md -o direct.md
cmp negotiated.md direct.md
```
