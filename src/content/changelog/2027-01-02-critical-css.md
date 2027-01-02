---
title: "Critical CSS: a pattern that survives a strict CSP"
date: "2027-01-02"
type: changed
relatedSlugs: [critical-css, content-security-policy]
---

The [critical CSS page](/spec/performance/critical-css/) recommended loading the main stylesheet with an inline `onload` handler, which the [Content Security Policy](/spec/security/content-security-policy/) we recommend blocks, leaving the page partly unstyled. It now puts the stylesheet at the end of `<body>`, which needs no JavaScript.
