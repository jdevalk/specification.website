---
title: "Cross-Origin Resource Sharing (CORS)"
slug: cors
category: security
summary: "CORS lets other origins read your responses in a browser. Send it only on resources meant for them: `*` for public data, and an exact allowlist plus Vary: Origin for anything tied to a signed-in user."
status: recommended
order: 64
appliesTo: [all]
relatedSlugs: [cross-origin-isolation, fetch-metadata, vary, subresource-integrity, cookie-attributes]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Fetch Standard — CORS protocol"
    url: "https://fetch.spec.whatwg.org/#http-cors-protocol"
    publisher: "WHATWG"
  - title: "Fetch Standard — CORS protocol and HTTP caches"
    url: "https://fetch.spec.whatwg.org/#cors-protocol-and-http-caches"
    publisher: "WHATWG"
  - title: "CORS Security Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "Cross-Origin Resource Sharing (CORS) configuration"
    url: "https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/CORS"
    publisher: "MDN"
---

## What it is

Browsers stop a script on one origin from reading responses that come from another. This is the same-origin policy. Cross-Origin Resource Sharing (CORS) is how a server makes an exception, by naming the origins that may read a response:

```http
Access-Control-Allow-Origin: https://app.example.com
```

**CORS is not a lock. It is a key you hand out.** Many people expect a strict CORS header to protect a server, but the protection is already there when you send nothing. Every CORS header loosens it. Two limits follow:

- **It is not access control.** Only browsers enforce it. A command-line client ignores it, so private data still needs authentication.
- **It controls reading, not sending.** Another site can still submit a form to your server, and your server will process it. Stopping that is the job of CSRF protection, such as a token or a [Fetch Metadata](/spec/security/fetch-metadata/) check.

The similar-sounding [`Cross-Origin-Resource-Policy`](/spec/security/cross-origin-isolation/) works in the other direction: it restricts who may embed a resource, such as an image or a script.

## Why it matters

Getting it wrong hurts in both directions.

- **Too open.** Some servers copy whatever `Origin` arrives into the response and add `Access-Control-Allow-Credentials: true`. Any website can then read your signed-in visitors' data through their own browsers.
- **Too closed.** Web fonts, public JSON, feeds and [files for agents](/spec/agent-readiness/machine-readable-formats/) cannot be read from another origin without the header. [Subresource Integrity](/spec/security/subresource-integrity/) on a script from another origin also needs it.

## How to implement

Sort your responses into three groups.

**1. Private to your own site.** Send no CORS headers. This is the right answer for most pages and most endpoints.

**2. Public and the same for everyone.** Send this on every response, not only when the request has an `Origin` header:

```http
Access-Control-Allow-Origin: *
```

Do not add `Vary: Origin` here, because the value never changes. A browser refuses to share a `*` response with a script that asked for credentials to be included, so `*` alone cannot expose a session. It can expose a service that trusts the network it runs on. Never send it from an intranet or a local development server.

**3. Readable by a few known origins, or with cookies.** Compare the `Origin` request header with a fixed list. If it matches exactly, return that origin:

```http
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Credentials: true
Vary: Origin
```

- Compare the whole origin: scheme, host and port.
- Send [`Vary: Origin`](/spec/performance/vary/) on every response from that URL, including those that do not match. Otherwise a cache can give one origin the answer meant for another.
- Leave out `Access-Control-Allow-Credentials` unless the client really needs cookies.

Some requests, such as a `PUT` or a `POST` with a JSON body, make the browser ask first with an `OPTIONS` request, called a preflight. It never carries cookies, so answer it without requiring a login, and check permission on the real request that follows. List only the methods and headers you accept, and use `Access-Control-Expose-Headers` for any response header that a script must be able to read.

This site ships it. Its public files are the same for every visitor, so they carry `Access-Control-Allow-Origin: *`, set explicitly for the Markdown copies and the discovery files in [`_headers`](https://github.com/jdevalk/specification.website/blob/main/public/_headers). The MCP server sends it too.

## Common mistakes

- **Reflecting any `Origin`** to make an error in the console go away.
- **Matching part of the name.** "Ends with `example.com`" also accepts `attackerexample.com`. "Starts with `https://example.com`" also accepts `https://example.com.attacker.net`.
- **Allowing `null`.** Any site can produce that origin with a sandboxed frame.
- **Allowing `http://` origins.** Someone on the network can then inject a script into that origin and read your response.
- **Trusting every subdomain.** One compromised subdomain can read everything the allowlist protects.
- **Adding the header to the whole site** because one endpoint needed it.
- **Writing the origin with a trailing slash.** `https://app.example.com/` never matches.

## Verification

```
curl -sI -H "Origin: https://not-allowed.example" https://example.com/api/account
```

A private endpoint must not return `https://not-allowed.example` in `Access-Control-Allow-Origin`. Repeat with `Origin: null`, and with a look-alike such as `https://example.com.attacker.net`. Then send an allowed origin, and check that the response carries that origin and `Vary: Origin`.

For a public file, expect `*` with and without the `Origin` header.
