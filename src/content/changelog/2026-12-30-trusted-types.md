---
title: "Trusted Types: what a nonce already blocks, and what it misses"
date: "2026-12-30"
type: changed
relatedSlugs: [trusted-types]
---

The [Trusted Types page](/spec/security/trusted-types/) now uses an example that a strict CSP really does let through. The old one, an `onerror` attribute written into `innerHTML`, is already blocked by a nonce. It also notes that dynamic `import()` is not covered.
