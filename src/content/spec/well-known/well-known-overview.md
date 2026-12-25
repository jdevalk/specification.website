---
title: "Well-known URIs"
slug: well-known-overview
category: well-known
summary: "The /.well-known/ path prefix is a standardised place to publish site-level metadata. RFC 8615 defines it; IANA keeps the registry of allowed names."
status: recommended
order: 10
appliesTo: [all]
relatedSlugs: [change-password, openid-configuration, oauth-authorization-server, oauth-protected-resource, security/https-tls, webfinger, apple-app-site-association, assetlinks-json, nodeinfo, api-catalog, webauthn, gpc-json, web-bot-auth, agentic-commerce-protocol, search-for-agents]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 8615 — Well-Known Uniform Resource Identifiers (URIs)"
    url: "https://www.rfc-editor.org/rfc/rfc8615"
    publisher: "IETF"
  - title: "IANA — Well-Known URIs Registry"
    url: "https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml"
    publisher: "IANA"
  - title: "RFC 8555 — Automatic Certificate Management Environment (ACME)"
    url: "https://www.rfc-editor.org/rfc/rfc8555"
    publisher: "IETF"
---

## What it is

A well-known URI is a resource served from a fixed path under `/.well-known/` on your origin. RFC 8615 reserves this prefix so that protocols and tools can probe a site for capabilities without guessing URLs or polluting the root namespace.

```
https://example.com/.well-known/change-password
https://example.com/.well-known/security.txt
https://example.com/.well-known/webfinger?resource=acct:user@example.com
```

`/.well-known/` is a URL namespace, not a directory you have to fill with files. Some well-known resources are static documents, but others are produced on demand: `/.well-known/change-password` is a redirect, and `/.well-known/webfinger` answers a query string. A client only cares about the path and the response, never whether a file sits on disk behind it, so any of these can be a dynamic route.

The names allowed under `/.well-known/` are not arbitrary. IANA maintains a public registry; new names go through a review process. If you publish at a name that is not registered, you are claiming a path that may later be assigned to someone else.

Some deployed protocols use names before registration. This specification documents [ACP discovery](/spec/agent-readiness/agentic-commerce-protocol/) and [search for agents](/spec/agent-readiness/search-for-agents/) as two examples, with its unregistered status explicit. That records implementation practice; it does not make the name registered or remove the allocation risk. Assess that risk when adopting such a protocol, and use registered names when designing a new discovery mechanism.

## Why it matters

- **Discoverability.** Clients, browsers, password managers, federated servers, mobile operating systems and crawlers know exactly where to look. They do not need configuration per site.
- **Interoperability.** Standardised paths are what let Mastodon, Apple, Google, OpenID Connect, ACME (Let's Encrypt) and others work across millions of sites without coordination.
- **Stability.** The reserved prefix keeps protocol metadata out of the way of your application's routing. You will not accidentally collide with `/security.txt` if it lives under `/.well-known/`.

Some capabilities span **several** well-known URIs that reference each other, so a client can follow the chain with no prior configuration. OAuth 2.0 discovery is the clearest example: a protected resource describes itself at [`/.well-known/oauth-protected-resource`](/spec/well-known/oauth-protected-resource/) and names its authorisation server(s), whose own metadata lives at [`/.well-known/oauth-authorization-server`](/spec/well-known/oauth-authorization-server/) — or [`/.well-known/openid-configuration`](/spec/well-known/openid-configuration/) for OpenID Connect.

## How to implement

- Serve the resource over **HTTPS** on the canonical host.
- Use the **exact path and filename** the spec defines. Case matters on most servers.
- Set the **correct Content-Type** (often `application/json`, sometimes plain text or JSON variants like `application/jrd+json`).
- Return **HTTP 200** with the body, or follow the spec where it allows a redirect (for example, `change-password`).
- Allow your CDN, firewall and authentication middleware to pass through. A well-known URI behind a login wall is invisible.
- **Do not invent new names.** If you need a new well-known URI, register it via the IETF process described in RFC 8615 §3.

### Leave the ACME path open

One well-known path matters even to sites that publish none: `/.well-known/acme-challenge/`. When a certificate is renewed with the HTTP-01 challenge, the certificate authority fetches a file there to check that you control the domain. If it cannot, the renewal fails, and visitors see nothing until the old certificate expires.

- **Answer on port 80.** The check always starts at `http://`, not `https://`. A redirect to HTTPS is fine, since authorities are expected to follow redirects. A closed port is not.
- **Ask for no login**, on staging sites too if they renew this way.
- **Exempt it from rules that block dot-paths.** Refusing `/.git/` and `/.env` is right. A rule that refuses every path starting with a dot also refuses `/.well-known/`.
- **Exempt it from bot protection and country blocking.** The request comes from a script, and from several places in the world at once.
- **On more than one server**, make sure each of them can answer, whichever one the check reaches.

This applies to HTTP-01 only. Certificates validated through DNS (DNS-01), and those your host or CDN manages for you, do not use the path in this way. [Certificate lifetimes are getting shorter](/spec/security/https-tls/), so a blocked path does its damage sooner than it used to.

## Common mistakes

- Publishing under `/well-known/` (no leading dot). The spec requires `/.well-known/`.
- Serving the file with `Content-Type: text/html` because a framework wrapped it.
- Requiring authentication, blocking by user-agent, or rate-limiting probes so aggressively that legitimate clients fail.
- A blanket "deny dotfiles" rule that catches `/.well-known/`, so certificate renewal fails weeks later.
- Inventing an unregistered name, or assuming a deployed convention is registered. Custom names belong elsewhere; an existing protocol using an unregistered name needs an explicit assessment of the allocation risk.

## Verification

- `curl -I https://example.com/.well-known/<name>` should return `200` and the correct content type.
- Check the [IANA registry](https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml). If an existing protocol uses an unregistered name, record that fact rather than describing it as registered.
- `curl -i http://example.com/.well-known/acme-challenge/test` should end in a `404` from your site, directly or after a redirect. A `401`, a `403`, a bot check or a refused connection would stop a renewal.
- Probe from a network outside your own to catch firewall and WAF rules.
