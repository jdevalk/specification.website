---
title: "Dangling DNS and subdomain takeover"
slug: subdomain-takeover
category: security
summary: "Remove a DNS record before you delete the service it points to. Otherwise someone else can claim that service and publish on your subdomain."
status: recommended
order: 122
appliesTo: [all]
relatedSlugs: [cookie-attributes, caa-records, dnssec, content-security-policy]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Subdomain takeover"
    url: "https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/Subdomain_takeover"
    publisher: "MDN"
  - title: "Subdomain Takeover Prevention Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Subdomain_Takeover_Prevention_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "RFC 7505 — A \"Null MX\" No Service Resource Record for Domains That Accept No Mail"
    url: "https://www.rfc-editor.org/rfc/rfc7505.html"
    publisher: "IETF"
  - title: "RFC 9989 — Domain-Based Message Authentication, Reporting, and Conformance (DMARC)"
    url: "https://www.rfc-editor.org/rfc/rfc9989.html"
    publisher: "IETF"
---

## What it is

A subdomain often points at a service run by someone else: a shop, a help desk, a storage bucket, an event site. When the service is cancelled but the DNS record stays, the record is **dangling**. If the provider lets a new customer claim the old name, that customer now decides what your subdomain shows.

The usual belief is that the leftover record is harmless, because the service is gone. The record is the dangerous part. It is a standing instruction to send your visitors to whoever holds that name next.

It is not only `CNAME` records:

- **`A` and `AAAA`** records can point at an address that your cloud provider has since given to another customer.
- **`NS`** records are the worst case. Whoever claims the zone controls every name below it.
- **`MX`** records can deliver mail for that name to a stranger.

## Why it matters

The attacker does not need to break into anything, and the page appears under your name.

- **Your other defences may trust it.** A cookie set for all of `example.com` is sent there. A [Content Security Policy](/spec/security/content-security-policy/) that allows `*.example.com` allows it. So does a sign-in service that accepts any subdomain as a return address.
- **HTTPS does not help.** Whoever controls the site can get a valid certificate for that name.
- **It happens to careful organisations.** In February 2025, attackers published scam pages on a subdomain of the US Centers for Disease Control and Prevention that still pointed at an [abandoned Azure site](https://www.infoblox.com/blog/threat-intelligence/cloudy-with-a-chance-of-hijacking-forgotten-dns-records-enable-scam-actor/).

## How to implement

**Get the order right:**

- **Setting up:** claim the name at the provider first. Create the DNS record last.
- **Taking down:** remove or change the DNS record first. Wait until its time to live has passed. Then delete the service.

**Keep it right:**

- **List every DNS record** with what it points to, who owns it and why it exists. Go through the list on a schedule, and whenever a project ends or a supplier changes.
- **Use the provider's domain verification** where there is one, and leave the verification record in place. It stops other customers from claiming your name.
- **Avoid wildcard records** such as `*.example.com`. They make every possible name resolve.

**Limit the damage if one slips through:**

- Give session cookies the [`__Host-` prefix](/spec/security/cookie-attributes/), which keeps them on one host.
- List exact hosts in the Content Security Policy and in sign-in return addresses, not a wildcard.

If a subdomain has been taken over, remove its DNS record first. Investigate after that.

This site has little to go wrong here. The two hosts it uses, `specification.website` and `mcp.specification.website`, are served by the provider that also runs its DNS. It sets no cookies, and its Content Security Policy names no wildcard host.

### Domains that send no mail

DNS records you never made can hurt you too. A domain that is used only for a website, or not used at all, can still be forged as the sender of an email. Say in DNS that it sends and accepts none:

```
example.com.         TXT  "v=spf1 -all"
_dmarc.example.com.  TXT  "v=DMARC1; p=reject"
example.com.         MX   0 .
```

The first line says that no server may send mail for the domain. The second asks receivers to reject mail that claims to come from it, on subdomains as well. The third, a Null MX, says that it accepts no mail. Check first that nothing uses the domain for email, including receipts and password resets. Our sister site covers [SPF](https://specification.email/spec/authentication/sender-policy-framework/), [DMARC](https://specification.email/spec/authentication/dmarc-policy/) and [Null MX](https://specification.email/spec/authentication/null-mx/) in full.

These records do not apply to this site, because its domain receives mail.

## Common mistakes

- Cancelling the service first and leaving the DNS "for later".
- Reading an error page from a provider on your own subdomain as a broken site. It can be a name waiting to be claimed.
- Checking only that a record resolves. A dangling record often does; the question is whether you own what it points to.
- Relying on [HSTS](/spec/security/hsts/) with `includeSubDomains`. It forces HTTPS, which the attacker can offer.
- Forgetting the domains and DNS zones that came with an acquisition.

## Verification

- Export the DNS zone. For each record, name the service it points to, and confirm in that provider's account that the service exists and is yours.
- Open every subdomain. Look for provider errors such as "no such app" or "bucket does not exist".
- Search the public certificate transparency logs for your domain to find subdomains you have forgotten.
- For a domain without mail, `dig +short TXT example.com`, `dig +short TXT _dmarc.example.com` and `dig +short MX example.com` return the three records above.
