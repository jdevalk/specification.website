---
title: "Well-known URIs: keep the ACME challenge path reachable"
date: "2026-12-25"
type: changed
relatedSlugs: [well-known-overview, https-tls]
---

The [well-known URIs overview](/spec/well-known/well-known-overview/) now covers `/.well-known/acme-challenge/`. A closed port 80, a login or a rule that blocks dot-paths makes certificate renewal fail, and nothing shows until the certificate expires.
