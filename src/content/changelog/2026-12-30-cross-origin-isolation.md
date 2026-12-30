---
title: "Cross-origin isolation: the cost is real, test before rollout"
date: "2026-12-30"
type: changed
relatedSlugs: [cross-origin-isolation]
---

The [cross-origin isolation page](/spec/security/cross-origin-isolation/) no longer calls COOP and CORP near-zero cost. COOP severs `window.opener` for legitimate popup flows such as payment and OAuth windows, and CORP stops other sites embedding your resources, so test before rollout. Links no longer expose `window.opener` by default either; browsers closed that years ago.
