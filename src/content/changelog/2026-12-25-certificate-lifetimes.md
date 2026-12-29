---
title: "HTTPS: shorter certificate lifetimes, and no more OCSP by default"
date: "2026-12-25"
type: changed
relatedSlugs: [https-tls, monitoring-uptime]
---

The [HTTPS and TLS page](/spec/security/https-tls/) no longer asks for OCSP stapling, which Let's Encrypt and other certificate authorities have stopped or may stop supporting. It now covers the falling maximum certificate validity (200 days today, 100 from March 2027, 47 from March 2029), and [monitoring and uptime](/spec/resilience/monitoring-uptime/) adds an alert for expiry.
