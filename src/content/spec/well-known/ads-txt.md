---
title: "/ads.txt"
slug: ads-txt
category: well-known
summary: "A plain-text file that lists which companies may sell advertising space on your site. Only applicable if you sell ads through ad networks or exchanges; without it, others can offer fake space in your name."
status: optional
order: 90
appliesTo: [all]
relatedSlugs: [well-known-overview, robots-txt, caa-records]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Ads.txt Version 1.1"
    url: "https://github.com/InteractiveAdvertisingBureau/Supply-Chain-Validation/blob/main/ads.txt%20v1.1.md"
    publisher: "IAB Tech Lab"
  - title: "Learn about ads.txt and app-ads.txt"
    url: "https://support.google.com/admanager/answer/7441288"
    publisher: "Google Ad Manager Help"
  - title: "Ads.txt FAQs"
    url: "https://support.google.com/adsense/answer/9785052"
    publisher: "Google AdSense Help"
---

## What it is

`/ads.txt` is a public list of the companies that are allowed to sell advertising space on your site. The name stands for Authorized Digital Sellers. Ad buyers' systems fetch the file and compare it with the offers they receive.

```txt
# Ad sellers for example.com
google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0
adexchange.example, 98765, RESELLER
OWNERDOMAIN=example.com
CONTACT=adops@example.com
```

It works like a [CAA record](/spec/security/caa-records/) for advertising: it stops nothing by itself, but it lets honest parties refuse what you did not authorise. It has nothing to do with what visitors see, and it does not control crawlers. That is [`robots.txt`](/spec/seo/robots-txt/).

The file lives in the root of the site, **not** under `/.well-known/`. The format is an IAB Tech Lab specification, version 1.1 from July 2022. It is an industry convention rather than a web standard, and ad exchanges and buyers fetch it routinely.

**Applies only if you sell advertising through ad networks or exchanges.** A site without ads does not need it.

## Why it matters

Automated ad sales work on trust in a label. A seller says "this space is on `example.com`", and without a check anyone can say it. Buyers then pay for ads on a respected site and get them somewhere else, and the money and the good name were yours.

There is a direct cost too. Google does not run an auction for a request from a site whose `ads.txt` exists but does not list the seller's identifier. A file that is out of date switches your own income off.

## How to implement

Publish the file at the root domain, `https://example.com/ads.txt`, with `200` and `Content-Type: text/plain`. The specification tells buyers to treat any other type as an error.

Each seller gets one line of comma-separated fields:

1. The seller's domain, as the seller specifies it.
2. Your account identifier at that seller.
3. `DIRECT` if you control that account yourself, `RESELLER` if you allowed someone else to sell your space through theirs.
4. Optionally, the seller's identifier at a certification authority.

Copy these lines from each ad company's own instructions. Then add:

- **`OWNERDOMAIN`**, the domain of the business that owns the site. Recommended, even if it is the same domain.
- **`MANAGERDOMAIN`**, only when another company sells all or most of your space for you.
- **`CONTACT`**, so that a buyer can report a problem.
- **`SUBDOMAIN`**, only on the root domain's file, when a subdomain has its own list.

Redirects are followed within your own root domain. Only one redirect to another domain is allowed, which is how an ad partner can host the file for you.

Review the list when a contract starts or ends. Every line is a permission, so remove sellers you no longer work with, and ask resellers to justify each line they want added.

If you sell no ads and want to say so, do not publish an empty file, which buyers are told to ignore. Use the placeholder line from the specification:

```txt
placeholder.example.com, placeholder, DIRECT, placeholder
```

A missing file says the opposite. On a `404`, the specification lets buyers assume that no seller is unauthorised.

This site does not ship it: we carry no advertising.

## Common mistakes

- **Putting it in `/.well-known/`.** Nobody looks there.
- **Returning the site's HTML error page with a `200`.** The file seems to exist and cannot be read.
- **Pasting a list of hundreds of resellers** without knowing who they are. That authorises all of them.
- **Marking a reseller as `DIRECT`.** Sellers publish a list of their own (`sellers.json`), and the two will not agree.
- **Forgetting your own identifier** after a change of account.
- **Blocking the file by country or with bot protection.** The readers are crawlers from everywhere.

## Verification

- `curl -iL https://example.com/ads.txt` ends in `200`, `Content-Type: text/plain`, and your list.
- Compare each line with the account pages of the ad companies you use. Each one shows the identifier it expects.
- Check the status that your ad network reports for the file. Google AdSense, for instance, lists it per site, and says that a change can take days to show, or up to a month on a site with few ad requests.
