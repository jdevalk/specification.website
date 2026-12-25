---
title: "Server-side rendering: the 2 MB limit"
date: "2026-12-25"
type: changed
relatedSlugs: [server-side-rendering]
---

[Server-side rendering](/spec/seo/server-side-rendering/) now covers how much HTML Googlebot reads: the first 2 MB, measured uncompressed. Content after that point is ignored without an error, so keep hydration data small and important tags early.
