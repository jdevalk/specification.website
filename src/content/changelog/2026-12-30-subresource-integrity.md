---
title: "Subresource Integrity: what it does not stop"
date: "2026-12-30"
type: changed
relatedSlugs: [subresource-integrity]
---

The [Subresource Integrity page](/spec/security/subresource-integrity/) now scopes the defence: SRI catches a file that changes on someone else's server, but not a compromised package built into your own bundle, as with event-stream, or a script whose response varies per browser and cannot be pinned, as with Polyfill.io. For scripts you cannot pin, self-host them or drop them.
