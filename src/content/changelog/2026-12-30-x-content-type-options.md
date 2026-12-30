---
title: "Serve scripts as text/javascript"
date: "2026-12-30"
type: changed
relatedSlugs: [x-content-type-options]
---

The [X-Content-Type-Options page](/spec/security/x-content-type-options/) now tells you to serve JavaScript as `text/javascript`, the type RFC 9239 registered in 2022. `application/javascript` is an obsolete alias; browsers accept both under `nosniff`, but new configurations should use the registered type.
