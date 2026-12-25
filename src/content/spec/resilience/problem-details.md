---
title: "Machine-readable errors (Problem Details)"
slug: problem-details
category: resilience
summary: "When an API request fails, return the right status code with an application/problem+json body, so that the client learns what went wrong and what to do next instead of parsing an HTML error page."
status: recommended
order: 15
appliesTo: [all]
relatedSlugs: [error-pages, maintenance-pages, soft-404, vary]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9457 — Problem Details for HTTP APIs"
    url: "https://www.rfc-editor.org/rfc/rfc9457.html"
    publisher: "IETF"
  - title: "HTTP Problem Types"
    url: "https://www.iana.org/assignments/http-problem-types/http-problem-types.xhtml"
    publisher: "IANA"
  - title: "Error responses"
    url: "https://developers.cloudflare.com/fundamentals/reference/error-responses/"
    publisher: "Cloudflare"
---

## What it is

Problem Details is a standard JSON format for describing an error in an HTTP response. RFC 9457 defines it, replacing RFC 7807, with its own media type:

```http
HTTP/1.1 403 Forbidden
Content-Type: application/problem+json
Content-Language: en

{
  "type": "https://api.example.com/problems/out-of-credit",
  "title": "You do not have enough credit",
  "status": 403,
  "detail": "Your balance is 30, but this costs 50.",
  "instance": "/requests/8f3a2c",
  "balance": 30
}
```

| Member     | Meaning                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `type`     | A URI that identifies the _kind_ of problem. This is what a client tests for. Without it, the value is `about:blank` |
| `title`    | A short name for that kind. It stays the same each time, apart from translation                                      |
| `status`   | A copy of the HTTP status code                                                                                       |
| `detail`   | What went wrong this time, written to help the caller fix it                                                         |
| `instance` | A URI for this one occurrence, useful in a support request                                                           |

All five are optional, and you can add your own members, such as `balance` here.

**The body does not replace the status code.** Caches, proxies and client libraries act on the real one, and the `status` member is only a copy. A `200` containing an error object tells all of them that the request succeeded. It is the API version of a [soft 404](/spec/seo/soft-404/).

**This applies to APIs**, including the endpoints your own front end calls. People who open a missing page still need an [HTML error page](/spec/resilience/error-pages/).

## Why it matters

A status code says what class of thing went wrong. It cannot say _which_ field was invalid or whether topping up an account would help. If the answer is a styled HTML page, a program has to guess. A script fails with "unexpected token `<`", and an AI agent spends its effort reading your navigation.

With a shared format, a client needs one error handler for every API that uses it. Spring and ASP.NET Core can produce it, and Cloudflare returns it for the errors it generates itself when a client asks for JSON.

## How to implement

- **Choose the status code first.** `4xx` means that the caller has to change something, `5xx` that the fault is yours. If the code says everything, as `404` often does, you need no problem type of your own.
- **Give each distinct problem a stable `type`.** Use an absolute URL under your control, and put a page there that explains the problem and how to solve it. Changing the URL later breaks the clients that test for it.
- **Put facts in members, not in prose.** The RFC tells clients not to parse `detail`. For a failed validation, add a list that points to each field:

  ```json
  {
    "type": "https://api.example.com/problems/invalid-request",
    "title": "Your request is not valid",
    "status": 422,
    "errors": [
      { "detail": "must be a positive integer", "pointer": "#/quantity" }
    ]
  }
  ```

- **Say when to retry in the header.** Send `Retry-After` with a [`429` or `503`](/spec/resilience/maintenance-pages/). HTTP clients already understand it, unlike a member that you invent.
- **Reveal nothing internal.** Leave out stack traces, SQL and file paths. Log those under the ID you return in `instance`.
- **Vary by `Accept` if one URL serves both people and programs.** Send HTML to browsers and `application/problem+json` to clients that ask for JSON, with [`Vary: Accept`](/spec/performance/vary/).

**Cover the layers in front of your application.** A firewall, load balancer or CDN produces errors of its own, and those are often HTML. Look out for custom error pages here: on Cloudflare, uploading one switches off the JSON version, so that every client gets your HTML.

**Keep a format that you already have.** RFC 9457 is meant for APIs that would otherwise invent one. GraphQL and JSON-RPC define their own errors, and those are what their clients expect.

This site does not ship it. Its search endpoint answers in Markdown, errors included, and its MCP server uses JSON-RPC errors.

## Common mistakes

- **Returning `200` with `{"error": …}`.**
- **A `status` member that differs from the real status code.**
- **Sending the body as `application/json`**, so that clients cannot tell it is a problem document.
- **Putting changing values in `title` or `type`**, such as an order number. Those belong in `detail`, `instance` or a member of your own.
- **Relying on the JSON alone for form errors.** Your front end still has to show them [next to the fields](/spec/accessibility/form-errors/).

## Verification

Cause a few errors on purpose: a missing record, an invalid body, an expired token.

```sh
curl -i -H 'Accept: application/json' https://api.example.com/orders/does-not-exist
```

- The status line shows the right `4xx` or `5xx`, and `Content-Type` is `application/problem+json`.
- The body parses as JSON, its `status` matches the status line, and its `type` URL opens a page that explains the problem.
- Repeat it for an error made by your CDN or firewall, such as a blocked or rate-limited request.
