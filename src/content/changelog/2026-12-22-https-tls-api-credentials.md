---
title: "HTTPS: authenticated APIs should refuse plain HTTP, not redirect it"
date: "2026-12-22"
type: changed
relatedSlugs: [https-tls]
---

The [HTTPS and TLS page](/spec/security/https-tls/) now separates web pages from authenticated APIs, following RFC 10095 (December 2026). Pages still redirect HTTP to HTTPS; an API should answer `403` or not listen on port 80, because a redirect arrives after the credential has already been exposed.
