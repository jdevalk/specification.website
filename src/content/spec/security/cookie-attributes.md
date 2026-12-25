---
title: "Cookie attributes — Secure, HttpOnly, SameSite"
slug: cookie-attributes
category: security
summary: "Every cookie should be Secure, HttpOnly where possible, and have an explicit SameSite. Use __Host- and __Secure- prefixes for session cookies."
status: required
order: 100
appliesTo: [all]
relatedSlugs: [https-tls, hsts, frame-ancestors, referrer-policy, clear-site-data, fetch-metadata, privacy/storage-access-api]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "draft-ietf-httpbis-rfc6265bis — Cookies: HTTP State Management Mechanism"
    url: "https://datatracker.ietf.org/doc/html/draft-ietf-httpbis-rfc6265bis"
    publisher: "IETF"
  - title: "MDN — Set-Cookie"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie"
    publisher: "MDN"
  - title: "OWASP — Session Management Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "web.dev — SameSite cookies explained"
    url: "https://web.dev/articles/samesite-cookies-explained"
    publisher: "web.dev"
---

## What it is

Cookies carry session state, authentication, and preferences. The `Set-Cookie` response header has a handful of attributes that decide how much the cookie can be abused if something goes wrong. Setting them correctly is one of the cheapest, highest-impact security wins on any site.

```http
Set-Cookie: __Host-session=abc123; Path=/; Secure; HttpOnly; SameSite=Lax
```

The attributes below are specified in RFC 6265bis (the in-progress update to RFC 6265).

## Why it matters

A cookie without `Secure` can leak over plain HTTP. A cookie without `HttpOnly` can be read by any JavaScript that runs in the page — including XSS payloads. A cookie without `SameSite` is attached to cross-site requests, which is exactly what CSRF needs. It is often said that browsers now treat a missing `SameSite` as `Lax`. Only Chromium-based browsers do (Chrome since version 80, February 2020). Firefox has the change behind a preference and Safari has not made it, so a cookie without the attribute can still travel with cross-site requests there. Set it yourself.

## How to implement

Set these attributes on every cookie unless you have a specific reason not to.

- **`Secure`** — sent only over HTTPS. Mandatory on any cookie that carries identity. Required for `SameSite=None` and `Partitioned`.
- **`HttpOnly`** — not exposed to `document.cookie`. Use on every session cookie. Skip it on cookies your JavaScript genuinely needs to read (preferences, A/B test bucket).
- **`SameSite=Lax`** — sent on top-level navigations to your site but not on cross-site iframes, images, or `fetch`. Sensible default for session cookies.
- **`SameSite=Strict`** — sent only on requests originating from your own site. Strongest CSRF defence; breaks the common pattern of arriving via an external link while already logged in.
- **`SameSite=None; Secure`** — required for cross-site cookies (third-party widgets, SSO, embedded checkouts). Use sparingly.
- **`Partitioned`** — gives a cookie set inside an embed a separate copy for each site that embeds it. See [below](#cookies-in-embeds-partitioned).

### Cookies in embeds: `Partitioned`

Third-party cookies are not all or nothing. A chat widget, a map or a video player often needs to remember something about the visitor on _this_ site, and has no need to recognise the same person on the next one. `Partitioned` says exactly that:

```http
Set-Cookie: __Host-chat=34d8g; Path=/; Secure; HttpOnly; SameSite=None; Partitioned
```

The browser stores the cookie under two keys: the embed's own host and the site in the address bar. The widget keeps its state across pages and subdomains of `site-a.example`, and starts empty on `site-b.example`, so the cookie cannot be used to follow people around.

Add it to any cookie your embed sets for use on one site. If the embed needs the _same_ cookie everywhere, as a shared login does, `Partitioned` is the wrong tool: use the [Storage Access API](/spec/privacy/storage-access-api/). Support is Chrome 114 (May 2023), Firefox 141 (July 2025) and Safari 26.2 (December 2025). Older versions ignore the attribute and treat the cookie like any other third-party cookie.

### Cookie prefixes

Two browser-enforced prefixes raise the bar further:

- **`__Secure-`** — the cookie name must start with `__Secure-`, and the browser only accepts the cookie if it has the `Secure` attribute.
- **`__Host-`** — name starts with `__Host-`, the cookie must be `Secure`, must have `Path=/`, and must not have a `Domain` attribute. Pins the cookie to the exact host.

Two newer prefixes, `__Http-` and `__Host-Http-`, add the guarantee that the cookie is `HttpOnly` and was set by the server, not by a script. Chrome 140 and Firefox 143 (both September 2025) enforce them; Safari does not, and treats them as ordinary names.

Use `__Host-` for session cookies whenever you can. It blocks subdomain takeover from rewriting the session cookie.

```http
Set-Cookie: __Host-session=abc123; Path=/; Secure; HttpOnly; SameSite=Lax
Set-Cookie: __Secure-prefs=dark; Path=/; Secure; SameSite=Lax; Max-Age=31536000
```

Always set an explicit `Path`, `Max-Age` or `Expires`, and a sensible value length. Avoid `Domain=example.com` unless you really need the cookie on subdomains.

## Common mistakes

- **No `Secure`.** A single HTTP request leaks the cookie.
- **No `HttpOnly` on session cookies.** Any XSS becomes an account takeover.
- **`SameSite=None` without `Secure`.** Chrome (since version 80) and Firefox (since 131) reject the cookie outright. Safari accepts it, so testing only there hides the mistake.
- **Leaving `SameSite` off because "`Lax` is the default".** It is in Chrome, not in Firefox or Safari.
- **Putting `__Host-` on a cookie with `Domain` set.** Browser ignores it.
- **Sharing one cookie across many subdomains by default.** Set `Domain` only when you actually need it.
- **Treating `SameSite` as a complete CSRF defence.** It is defence in depth, not a replacement for anti-CSRF tokens. `SameSite=Lax` still sends the cookie on top-level GET navigations, so a state-changing request reachable by `GET` and triggered from another site keeps the session attached; and `SameSite` keys on the registered domain, not the origin, so it trusts every subdomain. Pair it with per-request CSRF tokens or a `Sec-Fetch-Site` check for state-changing endpoints.

## Verification

- DevTools → Application → Cookies. Each row shows the attributes. Confirm `Secure`, `HttpOnly`, and `SameSite` on every session cookie.
- `curl -sI https://example.com | grep -i set-cookie`.
- Try setting `__Host-foo=1; Path=/` from a page without `Secure` — the browser should refuse.
- Audit cookies served by third parties; their defaults are not your defaults.
