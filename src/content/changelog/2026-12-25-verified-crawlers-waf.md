---
title: "robots.txt: crawlers blocked by a CDN or firewall"
date: "2026-12-25"
type: changed
relatedSlugs: [robots-txt, maintenance-pages]
---

[robots.txt](/spec/seo/robots-txt/) now explains why a crawler it allows can still be blocked: a bot challenge at the CDN or firewall. Exempt verified crawlers, slow them down with `429` or `503` instead of `403` or `404`, and never challenge the `robots.txt` file itself.
