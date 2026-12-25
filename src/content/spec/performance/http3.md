---
title: "HTTP/2 and HTTP/3"
slug: http3
category: performance
summary: "Serve over HTTP/2 at minimum and HTTP/3 where you can. Multiplexing eliminates head-of-line blocking; QUIC removes TCP handshake delays."
status: recommended
order: 90
appliesTo: [all]
relatedSlugs: [http1-workarounds, cache-control, compression, preload-prefetch-preconnect, compression-dictionary-transport]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9114 — HTTP/3"
    url: "https://www.rfc-editor.org/rfc/rfc9114"
    publisher: "IETF"
  - title: "RFC 9113 — HTTP/2"
    url: "https://www.rfc-editor.org/rfc/rfc9113"
    publisher: "IETF"
  - title: "MDN — Evolution of HTTP"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Evolution_of_HTTP"
    publisher: "MDN"
  - title: "MDN — Alt-Svc"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Alt-Svc"
    publisher: "MDN"
  - title: "RFC 9460 — Service Binding and Parameter Specification via the DNS (SVCB and HTTPS Resource Records)"
    url: "https://www.rfc-editor.org/rfc/rfc9460"
    publisher: "IETF"
---

## What it is

- **HTTP/1.1** (1997) — one request at a time per connection. Browsers open six parallel connections per origin to compensate. Plain text framing.
- **HTTP/2** (RFC 9113) — binary framing over a single TLS-over-TCP connection. Multiple requests interleaved (multiplexing). Header compression with HPACK.
- **HTTP/3** (RFC 9114) — same semantics as HTTP/2, but over QUIC instead of TCP. QUIC is a UDP-based transport with built-in TLS 1.3 and per-stream flow control.

HTTP/3 is advertised to clients via the `Alt-Svc` header on an HTTP/2 response:

```http
Alt-Svc: h3=":443"; ma=86400
```

After the first HTTP/2 connection, the browser remembers `Alt-Svc` and uses HTTP/3 directly for subsequent requests. An [HTTPS DNS record](#publish-an-https-dns-record) can say the same thing earlier, before the first connection.

## Why it matters

HTTP/2 fixed HTTP/1.1's head-of-line blocking at the application layer: a single slow response no longer holds up the others on the connection. Combined with header compression, it typically cuts overhead by 30–50% on resource-heavy pages.

HTTP/3 fixes TCP's head-of-line blocking at the transport layer. On a lossy mobile network, a single dropped packet in TCP stalls every stream until it's retransmitted. QUIC streams are independent, so the loss only affects the one stream. HTTP/3 also handles connection migration (e.g. Wi-Fi to cellular) without dropping the connection, and reduces handshake round-trips with 0-RTT.

For users on flaky networks — the majority of mobile users globally — the difference is large and measurable.

## How to implement

**Turn it on at the edge.** Most CDNs (Cloudflare, Fastly, CloudFront, Bunny, Akamai) support HTTP/3 with a single checkbox. The TLS certificate, HSTS, and origin setup don't change.

**Require TLS.** HTTP/2 and HTTP/3 are HTTPS-only in browsers. There is no path forward without a valid certificate.

**Drop HTTP/1.1 optimisations.** Domain sharding, image sprites, and CSS concatenation were workarounds for HTTP/1.1's 6-connection limit. Under HTTP/2 they hurt: they break caching, prevent prioritisation, and inflate transfer sizes. See [HTTP/1.1 workarounds](/spec/performance/http1-workarounds/) for what to drop and why.

**Keep one origin.** HTTP/2 and HTTP/3 reward consolidation. Splitting assets across `cdn1`, `cdn2`, `assets.` forces new connections; on a single origin everything reuses the same one.

**Verify `Alt-Svc`.** If you've enabled HTTP/3 but neither `Alt-Svc` nor an HTTPS DNS record announces it, browsers will never use it. Most edge providers add the header automatically.

### Publish an HTTPS DNS record

`Alt-Svc` arrives in a response, so the first visit always starts on HTTP/2 or older. An `HTTPS` record (RFC 9460) carries the same information in DNS, which the browser has to consult anyway:

```txt
example.com.  300  IN  HTTPS  1  .  alpn="h3,h2"
```

Despite the name, this is not DNS over HTTPS. It is a record type, next to `A` and `AAAA`. `1` is the priority, `.` means "this same host", and `alpn` lists the protocols the server speaks. Clients that do not know the record ignore it, so keep sending `Alt-Svc` as well. Firefox has used it to start on HTTP/3 without `Alt-Svc` [since version 129](https://www.firefox.com/en-US/firefox/129.0/releasenotes/) (August 2024) on Windows 11, Linux and Android; elsewhere it needs DNS over HTTPS switched on.

The record does two other things:

- **It moves visitors to HTTPS.** A browser that finds it treats an `http://` address as if it had been redirected. Chrome has done so since version 102 (May 2022) and Firefox since 92 (September 2021). So do not publish it for a host that still serves something different over plain HTTP. It does not replace [HSTS](/spec/security/hsts/), because DNS answers can be tampered with.
- **It can carry the key for Encrypted Client Hello** (ECH, [RFC 9849](https://www.rfc-editor.org/rfc/rfc9849), March 2026). ECH hides the host name that TLS otherwise sends in the clear. Chrome (since 117) and Firefox (since 119) use it. It helps when many sites share the same front end, as on a CDN: on a server that hosts one site, the IP address gives the name away regardless. The key has to match the server and change with it, so leave this to the provider that runs your TLS.

Many CDNs publish the record for you when they also run your DNS. If DNS and CDN are separate, add it by hand, and remove `h3` from it before you switch HTTP/3 off.

This site ships it: our record announces `h3` and `h2` and carries an ECH key, all managed by our CDN.

## Common mistakes

- TLS 1.0 or 1.1 still configured — HTTP/2 needs TLS 1.2+; HTTP/3 needs TLS 1.3.
- Domain sharding left over from HTTP/1.1 days, forcing extra connections.
- Inlining everything (CSS, JS, SVG) into HTML because that "saves a request" — under HTTP/2 it doesn't save much and it kills caching.
- An HTTPS record left behind after a move, announcing a protocol the new host does not speak.
- Firewall or load balancer blocking UDP/443. HTTP/3 won't work and there is no error message — the browser just silently falls back to HTTP/2.

## Verification

- DevTools → Network → right-click the columns header → enable "Protocol". You should see `h2` and ideally `h3` for repeat requests.
- `dig +short HTTPS example.com` prints the record. Expect `alpn="h3,h2"` or similar. Older versions of `dig` need `TYPE65` in place of `HTTPS`.
- `curl --http3 -I https://example.com` confirms HTTP/3 is reachable.
- [https://http3check.net](https://http3check.net) and Cloudflare Radar both probe HTTP/3 support.
