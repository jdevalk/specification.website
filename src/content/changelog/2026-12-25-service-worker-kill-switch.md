---
title: "Offline support: updating and removing a service worker"
date: "2026-12-25"
type: changed
relatedSlugs: [offline-support]
---

[Offline support and service workers](/spec/resilience/offline-support/) now shows how to remove a worker you have already shipped: deploy a replacement at the same URL that deletes its caches and unregisters itself. Deleting the file leaves the old worker in control. The page also explains the trade-off in `skipWaiting()`.
