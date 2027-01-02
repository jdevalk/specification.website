---
title: "No-Vary-Search: avoid `except` until browsers catch up"
date: "2027-01-02"
type: changed
relatedSlugs: [no-vary-search]
---

The [No-Vary-Search page](/spec/performance/no-vary-search/) taught an `except=` form that Chrome and Firefox ignore. The IETF draft changed that syntax in February 2026 and browsers still use the old one, so the page now recommends `params=(…)`, which works in both. It also lists browser support for the first time.
