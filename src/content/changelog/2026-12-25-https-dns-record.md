---
title: "HTTP/3: announce it in DNS with an HTTPS record"
date: "2026-12-25"
type: changed
relatedSlugs: [http3]
---

The [HTTP/2 and HTTP/3 page](/spec/performance/http3/) now covers the `HTTPS` DNS record. It lets a browser use HTTP/3 on the first visit, where `Alt-Svc` only helps from the second, and it carries the key for Encrypted Client Hello.
