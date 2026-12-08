---
title: "Agent Skills artefacts may live outside .well-known"
date: "2026-12-08"
type: changed
relatedSlugs: [agent-skills-discovery]
---

The [Agent Skills discovery](/spec/agent-readiness/agent-skills-discovery/) page now says the well-known location is required only for the index: a skill artefact may live anywhere its index entry points to, a CDN or a versioned docs path, resolved against the index URL per RFC 3986 §5. Verification now resolves the entry's actual `url` instead of assuming the conventional path. (Issue #360.)
