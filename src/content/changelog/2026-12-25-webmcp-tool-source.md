---
title: "WebMCP: modelContext is gone and annotations have new names"
date: "2026-12-25"
type: changed
relatedSlugs: [webmcp]
---

The [WebMCP page](/spec/agent-readiness/webmcp/) follows the draft's changes of 23 and 24 December 2026: `document.modelContext` is removed, and the boolean safety hints give way to `effectHint`, `outputTrustHint` and `audienceHint`. It also covers how tool errors now reach the caller and what a cross-origin frame needs before the browser's agent can see its tools. The status stays `optional`.
