---
title: "Sanitizer API: HTML Standard source, dated support, <base> warning"
date: "2026-12-16"
type: changed
relatedSlugs: [sanitizer-api]
---

The [Sanitizer API](/spec/security/sanitizer-api/) page now cites the HTML Standard instead of the WICG draft and dates support: `setHTML()` shipped in Firefox 148 and Chrome/Edge 146, Safari has not shipped it, so it is not Baseline. It also warns never to allowlist `<base>`, which Firefox still lets through and Chrome and Edge did until version 153.
