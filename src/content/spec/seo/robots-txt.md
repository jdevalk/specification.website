---
title: "robots.txt"
slug: robots-txt
category: seo
summary: "A plain-text file at the site root that tells crawlers which paths they may or may not fetch. Standardised in RFC 9309 and supported by every major search engine."
status: recommended
order: 10
appliesTo: [all]
relatedSlugs: [xml-sitemaps, robots-for-ai-crawlers, redirects, meta-robots, maintenance-pages]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9309 — Robots Exclusion Protocol"
    url: "https://www.rfc-editor.org/rfc/rfc9309.html"
    publisher: "IETF"
  - title: "Introduction to robots.txt"
    url: "https://developers.google.com/search/docs/crawling-indexing/robots/intro"
    publisher: "Google Search Central"
  - title: "How Google interprets the robots.txt specification"
    url: "https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec"
    publisher: "Google Crawling Infrastructure"
  - title: "How HTTP Status Codes Affect Google's Crawlers"
    url: "https://developers.google.com/crawling/docs/troubleshooting/http-status-codes"
    publisher: "Google Crawling Infrastructure"
  - title: "Moving to a CDN without overwhelming your origin (or blocking Googlebot)"
    url: "https://developers.google.com/search/blog/2026/11/crawling-cdn"
    publisher: "Google Search Central"
---

## What it is

`robots.txt` is a plain-text file served at the root of a host that tells automated crawlers which URL paths they are allowed to fetch. The format was finalised as a standard in 2022 as RFC 9309.

It must be reachable at exactly `/robots.txt` on the host, served as `text/plain`, and returned with a `200 OK`. A `404` is interpreted as "no restrictions"; a `5xx` is interpreted as "crawl nothing" by most crawlers.

```txt
User-agent: *
Disallow: /admin/
Disallow: /cart
Allow: /admin/public-policy

Sitemap: https://example.com/sitemap.xml
```

## Why it matters

- Saves crawl budget on URLs that have no value in search (faceted filters, internal search, login, cart).
- Keeps staging paths and admin areas out of crawler logs.
- The `Sitemap:` directive is the canonical way to point crawlers at your sitemap when they have not been told another way.
- AI crawlers and SEO tools also honour it — it is the broadest signal you have for "do not fetch this".

It is not a security mechanism. Anything you do not want public must be behind authentication. Disallowed URLs can still appear in search results if they are linked from elsewhere.

## How to implement

Group rules by user-agent. The most specific user-agent wins per RFC 9309.

```txt
User-agent: Googlebot
Disallow: /private/

User-agent: *
Disallow: /admin/
Allow: /

Sitemap: https://example.com/sitemap_index.xml
```

Rules to follow:

- One host per file. `robots.txt` only applies to the host it is served from, including the scheme and port.
- Paths are case-sensitive and treated as URL prefixes. `/Admin` and `/admin` are different.
- Wildcards (`*`) and end-of-URL anchors (`$`) are supported by Google, Bing, and most other major crawlers, but they are not in RFC 9309. Use them carefully.
- `Crawl-delay` is non-standard. Google ignores it; Bing and Yandex honour it. Prefer per-crawler rate settings in their dashboards.
- Keep the file under 500 KiB. Google truncates above that.

## Allowed here, blocked at the edge

`robots.txt` states what a crawler may fetch. It does not make sure the crawler can. If a CDN or web application firewall answers with a CAPTCHA, a JavaScript challenge or a `403`, a crawler you allow here still gets nothing. Google says that pages left behind such a wall will drop out of Search.

- **Exempt verified crawlers from bot challenges.** Most CDNs and firewalls have a setting for this. To refuse particular crawlers, name them instead of blocking everything automated.
- **Verify by address, not by name.** Anyone can send Googlebot's user-agent. Google publishes its crawlers' IP ranges, and a reverse DNS lookup followed by a forward one confirms a single request. [Web Bot Auth](/spec/agent-readiness/web-bot-auth/) is the emerging signature-based alternative.
- **Slow crawlers down with `429` or `503`, never `403` or `404`.** Google treats every other `4xx` as "this page does not exist" and removes the URL from its index. Keep it short: Google suggests a few hours, or one to two days at most. See [rate limiting](/spec/resilience/maintenance-pages/) for the response itself.
- **Never challenge `/robots.txt` itself.** RFC 9309 lets a crawler that receives a `4xx` for this file fetch anything, so a `403` removes your rules instead of enforcing them.

## Common mistakes

- `Disallow: /` accidentally left over from staging. This blocks the entire site.
- Assuming a named group inherits the `*` rules. A crawler obeys the `*` group only when no other group names it, so in the example above Googlebot may fetch `/admin/`. Repeat every shared `Disallow` line in each named group.
- Disallowing a URL that you also want deindexed. Crawlers cannot read a `noindex` they are not allowed to fetch.
- Adding a `Noindex:` line to robots.txt to keep a page out of search. It was never part of the standard, Google stopped honouring the unofficial version in September 2019, and unsupported lines are silently ignored. robots.txt governs crawling, not indexing: to deindex a page, let it be crawled and serve `noindex` in a meta robots tag or `X-Robots-Tag`.
- Blocking CSS and JS. Google needs to render the page to rank it.
- Serving `robots.txt` from a CDN that returns `5xx` during incidents — crawlers stop fetching the whole site.

## Verification

- Fetch `https://example.com/robots.txt` directly. Confirm `Content-Type: text/plain` and a `200`.
- In Search Console, run a live test in URL Inspection and look at the rendered page. A challenge page there means the firewall is stopping Google. Sending Googlebot's user-agent with `curl` does not test this: a good firewall rejects the imitation and admits the original.
- Use Google Search Console's robots.txt report to see the parsed rules and any warnings.
