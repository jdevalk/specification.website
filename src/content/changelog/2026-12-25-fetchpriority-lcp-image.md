---
title: "fetchpriority on the LCP image"
date: "2026-12-25"
type: changed
relatedSlugs: [preload-prefetch-preconnect, image-optimization]
---

The [preload, prefetch, preconnect page](/spec/performance/preload-prefetch-preconnect/) now recommends `fetchpriority="high"` on the LCP `<img>` itself. Preloading the image is only needed when the HTML does not contain it, and [image optimisation](/spec/performance/image-optimization/) points to the same advice.
