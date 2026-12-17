---
title: "AI Preferences: draft-09 excludes user-chosen input from ai-use"
date: "2026-12-17"
type: changed
relatedSlugs: [content-signals]
---

The [Content Signals](/spec/agent-readiness/content-signals/) page now reflects draft-09 of the IETF AI Preferences vocabulary (14 December 2026), which narrows `ai-use`: user-chosen input, such as an uploaded file or a URL the user pointed to, falls outside it, and preferences do not govern how content is obtained. The deployed `Content-Signal: ai-input` does not carry the same exclusion.
