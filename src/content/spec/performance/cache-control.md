---
title: "Cache-Control headers"
slug: cache-control
category: performance
summary: "Cache-Control tells browsers and CDNs how long to keep a response. Use immutable + max-age=31536000 for fingerprinted assets and short or no-cache for HTML."
status: required
order: 50
appliesTo: [all]
relatedSlugs: [compression, core-web-vitals, bfcache, vary, no-vary-search, conditional-requests, compression-dictionary-transport]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9111 — HTTP Caching"
    url: "https://www.rfc-editor.org/rfc/rfc9111"
    publisher: "IETF"
  - title: "RFC 5861 — HTTP Cache-Control Extensions for Stale Content"
    url: "https://www.rfc-editor.org/rfc/rfc5861"
    publisher: "IETF"
  - title: "MDN — Cache-Control"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control"
    publisher: "MDN"
  - title: "MDN — HTTP caching"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching"
    publisher: "MDN"
  - title: "MDN — Vary"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Vary"
    publisher: "MDN"
  - title: "OWASP ASVS 5.0 — V14 Data Protection"
    url: "https://github.com/OWASP/ASVS/blob/master/5.0/en/0x23-V14-Data-Protection.md"
    publisher: "OWASP"
---

## What it is

`Cache-Control` is an HTTP response header that governs how, where, and for how long a response may be stored and reused. It is defined in RFC 9111 and replaces the older `Expires` and `Pragma` headers.

```http
Cache-Control: public, max-age=31536000, immutable
```

Key directives:

- `public` — any cache may store it (CDN, proxy, browser).
- `private` — only the user's browser may store it.
- `no-cache` — store, but revalidate before reuse.
- `no-store` — do not store at all.
- `max-age=<seconds>` — fresh for this many seconds.
- `s-maxage=<seconds>` — same, but only for shared caches (CDNs).
- `immutable` — promise that the body will never change, so the browser can skip revalidation.
- `stale-while-revalidate=<seconds>` — serve stale while fetching a fresh copy in the background.
- `stale-if-error=<seconds>` — keep serving the cached copy when the origin returns an error or is unreachable.

## Why it matters

A correct cache policy is the cheapest possible performance win. Repeat visitors download nothing for cached assets. CDNs absorb traffic before it reaches your origin. Without it, every page view re-fetches the same CSS, JS, and images. With it, the second visit can be near-instant.

`no-cache` is also a privacy tool: it forces revalidation of HTML so users see your latest content, while still allowing 304s.

## How to implement

**Fingerprinted assets — cache forever.** If the URL contains a content hash (`app.4f3a2b.js`), the body cannot change. Cache aggressively:

```http
Cache-Control: public, max-age=31536000, immutable
```

`immutable` matters: without it, Firefox revalidates on reload even with `max-age` set.

**HTML — short or no cache.** Pages change often and rarely have fingerprinted URLs. Use:

```http
Cache-Control: public, max-age=0, must-revalidate
```

A page that changes every minute needs nothing stronger. `max-age=0` or `no-cache` already makes the browser check before it reuses a copy. Pair with a validator so revalidation is cheap — see [conditional requests](/spec/performance/conditional-requests/).

**Per-user content — private.** Anything personalised needs `private` to prevent shared caches from leaking one user's data to another.

**Sensitive pages — `no-store`.** Bank statements, medical results, account and payment details: on these, a copy left on disk is the problem, and `private` allows one. Send:

```http
Cache-Control: no-store
```

This is about the content, not about how often it changes. `no-store` has a cost, because browsers may also keep the page out of the [back/forward cache](/spec/performance/bfcache/) and reload it in full when the visitor presses back. For a sensitive page that is a fair price, and often what you want after sign-out. On an ordinary page it buys nothing. It covers HTTP caches only: a service worker that stores the response itself ignores the header, so exclude these pages there too.

**Do not let the CDN overrule you.** A CDN rule that caches by file extension ("cache everything ending in `.css`") can store a private page. If `/account/anything.css` returns the account page, an attacker only has to get a signed-in visitor to open that link, then request the same address and read the stored copy. This is web cache deception. Let the CDN follow your `Cache-Control` header, and answer an address that does not exist with a [404](/spec/resilience/error-pages/), not with the nearest page that does.

**Set [`Vary`](/spec/performance/vary/) correctly.** If the response varies by `Accept-Encoding` or `Accept-Language`, set `Vary` accordingly. Missing `Vary` causes a CDN to serve gzip to a client that asked for brotli.

**Survive origin failures — `stale-if-error`.** Defined in RFC 5861, this directive tells shared caches and browsers to keep serving the last good copy when a revalidation request fails — a 5xx from the origin, a timeout, or a connection error. It turns a backend outage into stale-but-working pages instead of error pages:

```http
Cache-Control: public, max-age=3600, stale-while-revalidate=86400, stale-if-error=604800
```

Here the edge keeps responding from cache for up to a week while you fix the origin. It is the cheapest resilience measure there is; pair it with [maintenance pages](/spec/resilience/maintenance-pages/) for planned downtime and [graceful degradation](/spec/resilience/graceful-degradation/) so a cached page still works if its scripts do not. This site sends `stale-if-error` on its short-lived content responses — the per-page Markdown mirrors, the JSON-LD graphs, and the sitemaps.

Note that `stale-if-error` is overridden by `must-revalidate` (RFC 9111 forbids serving stale once a `must-revalidate` response is stale), so don't combine the two on the same response.

## Common mistakes

- No `Cache-Control` at all. Browsers then use heuristic caching, which is unpredictable.
- `max-age=31536000` on HTML. Users get stale pages and you can't fix bugs without changing the URL.
- `no-cache` mistaken for "do not cache". It only means "revalidate first". Use `no-store` to actually prevent storage.
- `no-store` on every page "to be safe". Keep it for sensitive content.
- Missing `Vary: Accept-Encoding` when serving brotli/gzip via a CDN.
- Fingerprinted URL without `immutable` — Firefox will still revalidate on reload.

## Verification

- `curl -I https://example.com/app.4f3a2b.js` — confirm `Cache-Control` is set.
- Request a signed-in page with a made-up suffix, such as `/account/test.css`. Expect a 404, and no cache-hit header on a second request.
- `curl -I https://example.com/sitemap-index.xml` — confirm the responses you rely on carry `stale-if-error`.
- DevTools → Network → Size column shows "(memory cache)" or "(disk cache)" for cached resources.
- Webhint and Lighthouse flag inefficient cache policy.
