---
title: "robots.txt does not reliably stop fetches a user asked for"
date: "2026-12-25"
type: changed
relatedSlugs: [robots-for-ai-crawlers]
---

[robots.txt for AI crawlers](/spec/agent-readiness/robots-for-ai-crawlers/) now separates crawlers from user-triggered fetchers such as `ChatGPT-User` and `Google-Agent`. OpenAI, Perplexity, Google, Meta and Amazon say these may ignore your rules, so a fetch that must not happen has to be refused at the server.
