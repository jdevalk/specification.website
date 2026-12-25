---
title: "Domain and DNS continuity"
slug: domain-and-dns-continuity
category: resilience
summary: "Keep the domain renewed, locked against transfer and tied to a contact address that still works if the domain does not. Spread its name servers so that one failure cannot take them all out."
status: recommended
order: 65
appliesTo: [all]
relatedSlugs: [dnssec, ipv6, monitoring-uptime, caa-records, for-sale-dns]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 2182 — Selection and Operation of Secondary DNS Servers"
    url: "https://www.rfc-editor.org/rfc/rfc2182"
    publisher: "IETF"
  - title: "RFC 9083 — JSON Responses for the Registration Data Access Protocol (RDAP)"
    url: "https://www.rfc-editor.org/rfc/rfc9083"
    publisher: "IETF"
  - title: "Expired Registration Recovery Policy"
    url: "https://www.icann.org/resources/pages/errp-2013-02-28-en"
    publisher: "ICANN"
  - title: "EPP Status Codes | What Do They Mean, and Why Should I Know?"
    url: "https://www.icann.org/resources/pages/epp-status-codes-2014-06-16-en"
    publisher: "ICANN"
---

## What it is

Everything on a site depends on two things that sit outside the web server:

1. **The registration.** You hold a domain name for a fixed term, through a registrar. If it is not renewed, it stops working and can go to somebody else.
2. **The authoritative name servers.** They tell the world where the site and its email live. If none of them answers, no visitor can find a server that is otherwise healthy.

The common belief is that an expired domain is held for you while you sort it out. That is only partly true. For generic top-level domains such as `.com` and `.org`, ICANN lets a registrar delete a name at any time after it expires. The guaranteed protection comes after deletion: a 30-day redemption period in which you can get the name back, usually for an extra fee and with DNS switched off. Many registrars also offer a renewal period before deletion, but it is optional. Country-code domains set their own rules.

## Why it matters

- **It takes everything down at once.** The site, the API and email all stop together. That includes the mailbox that would have received the renewal reminder.
- **It may not be reversible.** A new owner of the domain receives its traffic and incoming email, and can use that email to reset passwords on accounts registered with it.
- **Hosting redundancy does not help.** A second data centre is no use if the name does not resolve.

## How to implement

**Protect the registration:**

- **Turn on automatic renewal**, and check that the payment card will still be valid on the renewal date. For an important domain, renew for several years as well.
- **Use a contact address on a different domain.** The registrar's reminders go to it: for generic domains, about a month and about a week before expiry. ICANN's policy tells registrars to advise a second address that does not depend on the domain itself.
- **Keep the transfer lock on.** It appears as `clientTransferProhibited` and makes the registry reject a transfer to another registrar until you remove it. Some registries also offer a registry lock, a slower and stronger form for names you cannot afford to lose.
- **Register the domain to the organisation**, not to an employee or an agency. Give more than one person access, with multi-factor authentication.
- **Monitor the expiry date** as you would a certificate's.

**Protect the name servers:**

- **List at least two, and preferably three.** Two is the minimum for any zone; RFC 2182 recommends three for most organisations.
- **Spread them.** They must be in different places and on different network paths, so that one power or routing failure cannot remove them all. Two host names in one rack do not meet this.
- **Judge the network, not the number of names.** A managed DNS provider usually serves two or more names from many locations, which can meet the requirement. A second provider also protects you if the first one fails as a company or a platform, at the cost of keeping two zones and their [DNSSEC](/spec/security/dnssec/) signatures in step. Few sites need it.

This site ships it: the domain carries the transfer lock, and its two name servers are run by a DNS provider with a global network. We do not use a second provider.

## Common mistakes

- The registrar account belongs to someone who has left.
- The registrant address is on the domain that is about to expire.
- Dropping an old domain after a rebrand. Its links, and any account still tied to its email, go to the next owner. Keep it registered and [redirecting](/spec/seo/redirects/).
- Moving to a new DNS provider and leaving the old name servers in the delegation.
- Running both name servers on the web server itself, so that they fail together.

## Verification

- Look up the domain in RDAP, the successor to WHOIS, for example with [ICANN's lookup tool](https://lookup.icann.org/). `status` includes `client transfer prohibited`, and the `expiration` event is a comfortable distance away. Some country-code registries, `.nl` among them, do not publish an expiry date; check those at the registrar.
- `dig +short NS example.com` lists at least two servers. Query each one with `dig @<server> example.com SOA` and confirm that every one of them answers.
- Send a message to the registrant contact address, and confirm that somebody reads it.
