---
title: "/.well-known/oauth-authorization-server"
slug: oauth-authorization-server
category: well-known
summary: "A JSON metadata document describing a plain OAuth 2.0 authorisation server's endpoints and capabilities. The non-OIDC sibling of openid-configuration; only needed if you run an authorisation server."
status: optional
order: 31
appliesTo: [all]
relatedSlugs: [openid-configuration, oauth-protected-resource, well-known-overview, auth-md, mcp-and-tool-discovery]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 8414 — OAuth 2.0 Authorization Server Metadata"
    url: "https://www.rfc-editor.org/rfc/rfc8414"
    publisher: "IETF"
  - title: "RFC 9728 — OAuth 2.0 Protected Resource Metadata"
    url: "https://www.rfc-editor.org/rfc/rfc9728"
    publisher: "IETF"
  - title: "OAuth Client ID Metadata Document (Internet-Draft)"
    url: "https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/"
    publisher: "IETF"
  - title: "OpenID Connect Discovery 1.0"
    url: "https://openid.net/specs/openid-connect-discovery-1_0.html"
    publisher: "OpenID Foundation"
  - title: "IANA — Well-Known URIs Registry"
    url: "https://www.iana.org/assignments/well-known-uris/well-known-uris.xhtml"
    publisher: "IANA"
---

## What it is

`/.well-known/oauth-authorization-server` is a JSON metadata document, defined by **RFC 8414**, that an OAuth 2.0 **authorisation server** publishes to describe itself: where to send authorisation requests, where to exchange tokens, which scopes and grant types it supports, and where its signing keys live (`jwks_uri`).

It is the plain-OAuth sibling of [`/.well-known/openid-configuration`](/spec/well-known/openid-configuration/). The two carry almost the same fields — OpenID Connect Discovery came first, and RFC 8414 was modelled on it — but they describe different servers. Publish `openid-configuration` if you are an **OpenID Connect** provider (you issue `id_token`s and expose a UserInfo endpoint); publish `oauth-authorization-server` if you are a **plain OAuth 2.0** authorisation server with no OIDC layer. A server that is both may publish both.

## Why it matters

- **Zero hand-configuration.** A client needs only your issuer URL and discovers every endpoint from this document.
- **It completes the discovery chain.** A protected resource's [`oauth-protected-resource`](/spec/well-known/oauth-protected-resource/) metadata (RFC 9728) lists its `authorization_servers`; the client fetches this document from each to find the token endpoint. Resource metadata says _who_ issues tokens; this says _how_ to get one.
- **Key rotation and capability negotiation.** `jwks_uri` is the canonical key source, and `scopes_supported` / `grant_types_supported` tell clients what you allow.

Only publish it if you actually run an authorisation server. An application that merely _consumes_ OAuth — "sign in with someone else's provider" — is a client, not a server, and has nothing to advertise here.

## How to implement

Serve the document as `application/json` over HTTPS. A minimal payload:

```json
{
  "issuer": "https://login.example.com",
  "authorization_endpoint": "https://login.example.com/oauth2/authorize",
  "token_endpoint": "https://login.example.com/oauth2/token",
  "jwks_uri": "https://login.example.com/oauth2/jwks",
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "scopes_supported": ["read", "write"]
}
```

The one rule that trips people up: for an issuer that has a **path component**, RFC 8414 _inserts_ the well-known segment before the path — issuer `https://example.com/tenant1` → `https://example.com/.well-known/oauth-authorization-server/tenant1` — whereas OIDC _appends_ it (`https://example.com/tenant1/.well-known/openid-configuration`). Get this wrong and multi-tenant clients cannot find you.

Otherwise the mechanics match [`openid-configuration`](/spec/well-known/openid-configuration/): keep `issuer` an exact match for the URL clients use, serve over HTTPS, return `200`, cache for minutes-to-hours, and let it through any authentication middleware.

### Let clients identify themselves by URL

This document tells a client about your server. Your server also needs to know about the client: its name and where it may send people back to. That normally means registering each client in advance, which does not work for an AI assistant that meets your server for the first time.

A **Client ID Metadata Document** solves this from the client's side. The client publishes a JSON file on its own domain and uses that file's URL as its `client_id`:

```json
{
  "client_id": "https://app.example.net/oauth/client.json",
  "client_name": "Example Assistant",
  "redirect_uris": ["https://app.example.net/callback"],
  "token_endpoint_auth_method": "none"
}
```

If your server can read these, say so in your own metadata:

```json
{
  "client_id_metadata_document_supported": true
}
```

**Agents do not need an open registration endpoint.** The Model Context Protocol [deprecated dynamic client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) in its 2026-07-28 revision and recommends this method instead. Nothing is stored for clients that never return, and one client URL works with every server.

The cost is that your server now fetches addresses that strangers supply. The draft sets these rules:

- Never fetch a URL that resolves to a private or other special-use IP address, and do not follow redirects.
- Accept only a `200` response, and stop reading after a small limit. The draft suggests 5 kilobytes.
- Reject the document unless its `client_id` is identical to the URL you fetched and the requested redirect URI is listed in it.
- Show the hostname of the `client_id` on the consent screen. Anyone can put a well-known name or logo in the file.

It is a working-group draft, not yet an RFC. On 25 December 2026 the MCP servers of Linear, Notion and Sentry advertised support, as did Bluesky and Hugging Face.

This site runs no authorisation server, so it publishes neither document.

## Common mistakes

- An `issuer` value that does not match the URL clients use — differing by a trailing slash, port, or hostname casing. The single most common "invalid issuer" cause.
- Using OIDC's _append_ rule instead of RFC 8414's _insert_ rule for path-bearing issuers.
- Publishing it when you only consume OAuth. That makes you a client, not a server.
- Advertising `client_id_metadata_document_supported` while your fetcher can still reach internal addresses.
- Serving it as `text/html` or behind authentication.

## Verification

```
curl -s https://login.example.com/.well-known/oauth-authorization-server | jq .
```

The response should be valid JSON with at least `issuer`, `authorization_endpoint`, `token_endpoint`, and `jwks_uri`. The `issuer` value must equal the URL prefix you advertise to clients.

If you advertise Client ID Metadata Documents, start a sign-in with a `client_id` URL that points to a private address, and another whose document names a different `client_id`. Both must fail without sending the person on to the client.
