---
title: "CSP: `form-action` joins the recommended policy"
date: "2026-12-25"
type: changed
relatedSlugs: [content-security-policy]
---

The [Content Security Policy page](/spec/security/content-security-policy/) now includes `form-action` in its recommended policy. `default-src` does not cover it, so without it an injected form can send what a visitor types to any site.
