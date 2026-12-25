---
title: "OpenAPI descriptions for public APIs"
slug: openapi-description
category: agent-readiness
summary: "If you offer a public HTTP API, publish an OpenAPI description at a stable URL and link to it with service-desc. Tools and agents can then learn every operation, parameter and error without reading your documentation."
status: recommended
order: 78
appliesTo: [all]
relatedSlugs: [api-catalog, link-headers, mcp-and-tool-discovery, deprecation-and-sunset, stable-urls]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "OpenAPI Specification v3.2.1"
    url: "https://spec.openapis.org/oas/v3.2.1.html"
    publisher: "OpenAPI Initiative"
  - title: "RFC 8631 — Link Relation Types for Web Services"
    url: "https://www.rfc-editor.org/rfc/rfc8631.html"
    publisher: "IETF"
  - title: "RFC 9727 — api-catalog: A Well-Known URI and Link Relation to Help Discovery of APIs"
    url: "https://www.rfc-editor.org/rfc/rfc9727.html"
    publisher: "IETF"
---

## What it is

An OpenAPI description is a JSON or YAML file that lists what an HTTP API can do: its paths, methods, parameters, request and response bodies, errors and authentication. The format is maintained by the OpenAPI Initiative. The current version is 3.2.1, of September 2026.

**Applies only if you offer an HTTP API to people outside your own team.** A site without one can skip this page.

An API reference page is not a substitute. It explains the API to a person, while a description gives a program exact names and types. You need both, and the page can be generated from the file.

It is not the same as [MCP](/spec/agent-readiness/mcp-and-tool-discovery/) either. An MCP server is something you build and run for agents. An OpenAPI description documents the API you already have, for any client.

## Why it matters

- **Clients stop guessing.** Without a description, a developer's tool or an agent infers field names from examples, and gets some of them wrong.
- **One file feeds many tools:** client libraries, reference documentation, tests, mock servers and API gateways. Some assistants can also call an API from it: ChatGPT's custom GPTs take an OpenAPI schema for their actions.
- **Changes become visible.** Comparing two versions of the file shows whether a release breaks existing clients.

## How to implement

**Publish it at a stable URL**, without a login, and serve it as `application/json` or `application/yaml`. The specification recommends naming the file `openapi.json` or `openapi.yaml`. No standard fixes its path, so nobody can find it unless you link to it.

**Link to it with `service-desc`.** RFC 8631 defines that relation for descriptions meant for machines, and `service-doc` for documentation meant for people. Send both from the API itself:

```http
Link: <https://api.example.com/openapi.json>; rel="service-desc"; type="application/json",
      <https://example.com/docs/api/>; rel="service-doc"; type="text/html"
```

List the same links in your [API catalogue](/spec/well-known/api-catalog/), so that a client starting from your main domain finds them too.

**Write it for a reader who sees nothing else:**

```yaml
openapi: 3.1.2
info:
  title: Example Orders API
  version: 2.4.0
servers:
  - url: https://api.example.com/v2
paths:
  /orders/{orderId}:
    get:
      operationId: getOrder
      summary: Get one order
      description: Returns an order the caller owns. Use listOrders to find its ID.
      parameters:
        - name: orderId
          in: path
          required: true
          schema: { type: string }
      security:
        - bearerAuth: []
      responses:
        "200":
          description: The order
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Order" }
        "404":
          description: No such order, or it belongs to someone else
components:
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer }
  schemas:
    Order:
      type: object
      required: [id, status]
      properties:
        id: { type: string }
        status: { type: string, enum: [open, shipped, cancelled] }
```

- **Give every operation an `operationId`** and keep it. It must be unique, and generated code and agent tools use it as the name of the function.
- **Use `description` to say when to use an operation**, not to repeat its path.
- **Describe the errors.** List the status codes a client should expect and what they mean.
- **Declare authentication** in `securitySchemes`, and never put a real key in an example.
- **Mark old operations `deprecated: true`** before you remove them. See [deprecation and sunset](/spec/resilience/deprecation-and-sunset/).
- **Pick a version your users' tools read.** Support for 3.2 is newer than for 3.1, which the example above uses.

**Keep it true.** Generate the file from the code, or test the API against it on every release.

This site does not ship one. Its only public HTTP API of its own is a [search endpoint](/spec/agent-readiness/search-for-agents/) with a single parameter, which is linked to its documentation with `service-doc`.

## Common mistakes

- **A description that no longer matches the API.** Clients trust it, so it does more harm than none.
- **Publishing only a rendered documentation page** that builds itself with JavaScript, with no link to the file behind it.
- **Exposing internal endpoints** because the file is generated from all the code. Filter it to the public API. Leaving an endpoint out hides it but does not protect it.
- **Listing only the `200` response.**

## Verification

- Request the API and check that the `Link` header points to the description:

  ```sh
  curl -sI https://api.example.com/v2/ | grep -i '^link'
  ```

- Fetch that URL without credentials. Expect `200` and a file that starts with an `openapi` version.
- Run it through an OpenAPI validator, and generate a client from it. Then make one real call with that client, including one that should fail.
