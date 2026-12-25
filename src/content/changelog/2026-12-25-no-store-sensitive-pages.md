---
title: "Cache-Control: `no-store` is for sensitive pages, not for dynamic ones"
date: "2026-12-25"
type: changed
relatedSlugs: [cache-control, bfcache]
---

The [Cache-Control page](/spec/performance/cache-control/) suggested `no-store` for highly dynamic pages, which contradicted the [back/forward cache page](/spec/performance/bfcache/). It now reserves `no-store` for sensitive content, and explains how a CDN rule that caches by file extension can expose a signed-in page.
