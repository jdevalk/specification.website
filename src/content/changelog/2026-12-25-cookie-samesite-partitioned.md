---
title: "Cookies: `SameSite` is not `Lax` by default everywhere; `Partitioned` added"
date: "2026-12-25"
type: changed
relatedSlugs: [cookie-attributes, storage-access-api]
---

The [cookie attributes page](/spec/security/cookie-attributes/) said that modern browsers default a missing `SameSite` to `Lax`. Only Chromium-based browsers do. The page now also covers `Partitioned` cookies for embeds, and the [Storage Access API page](/spec/privacy/storage-access-api/) says when that is the simpler choice.
