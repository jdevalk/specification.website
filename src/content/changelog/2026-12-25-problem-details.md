---
title: "Machine-readable errors (Problem Details)"
date: "2026-12-25"
type: added
relatedSlugs: [problem-details, error-pages]
---

New page on [machine-readable errors](/spec/resilience/problem-details/): when an API request fails, send the right status code with an `application/problem+json` body (RFC 9457), and check that your CDN or firewall does not answer with HTML instead.
