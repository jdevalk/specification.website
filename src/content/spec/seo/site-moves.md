---
title: "Site moves and migrations"
slug: site-moves
category: seo
summary: "When a site changes domain or URL structure, redirect every old URL to its own new equivalent, update every other signal at the same time, and keep both the redirects and the old domain."
status: recommended
order: 62
appliesTo: [all]
relatedSlugs: [redirects, stable-urls, canonical-url, xml-sitemaps, hreflang, https-tls, webauthn]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9110 — HTTP Semantics, redirection 3xx"
    url: "https://www.rfc-editor.org/rfc/rfc9110.html#name-redirection-3xx"
    publisher: "IETF"
  - title: "Site Moves and Migrations"
    url: "https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes"
    publisher: "Google Search Central"
  - title: "Change of Address tool"
    url: "https://support.google.com/webmasters/answer/9370220"
    publisher: "Google Search Console Help"
---

## What it is

A site move is any change that gives existing pages a new URL: a new domain, two sites merged into one, or a new platform with different paths. Moving to another host while every URL stays the same is a different and much smaller job: DNS changes, URLs do not, and no redirects are needed.

[Redirects](/spec/seo/redirects/) covers the status codes for one URL. This page covers doing it for a whole site at once.

The belief that causes the most damage is that **redirecting everything to the new home page is enough**, because the new sitemap will take care of the rest. A sitemap says which URLs exist now. It does not say which old page became which new one; only a redirect from each old URL does. Google warns that many old URLs pointing at one irrelevant page may be treated as [soft 404s](/spec/seo/soft-404/).

## Why it matters

Every link, bookmark, citation and search result still points at the old address. If the move goes wrong, all of them break on the same day, and the ones on other people's sites cannot be fixed by you.

Done properly, a move costs little. Google says permanent redirects do not cause a loss in PageRank, although rankings can fluctuate while it recrawls: a few weeks for most pages of a small or medium-sized site, longer for a large one.

## How to implement

**Before the move**

1. **List every old URL.** Combine sitemaps, the CMS, server logs, analytics and the pages that other sites link to. Include images, PDFs and other downloads.
2. **Map each URL to its real equivalent.** A new domain with the same paths needs one rule. Anything else needs a table. Content that is not coming along should return `404` or `410`, not a redirect to something unrelated.
3. **Change one thing at a time.** A new domain, a new platform and a new design in the same week leave you unable to tell which one caused a problem.
4. **Test the map** against the new site before switching.

**On the day**, redirect each old URL straight to its final address with `301` or `308`. Update older redirects too, so that they do not become chains. Then make every other signal name the new URLs:

- [canonical links](/spec/foundations/canonical-url/) and [`hreflang`](/spec/i18n/hreflang/) annotations
- [XML sitemaps](/spec/seo/xml-sitemaps/) and internal links
- URLs in structured data, Open Graph tags and feeds
- `robots.txt` on the new site, without the `Disallow` or `noindex` that kept the unfinished version out of search

If the domain or subdomain changed, file a change of address in Search Console for each variant of the old one, including `www`. The tool is not meant for HTTP to HTTPS, `www` to non-`www`, or path changes.

**After the move**, watch the logs of the new site for `404`s, and add the redirects you missed.

**Keep the redirects, and the old domain, for good.** The figures in Google's documentation are minimums for its own processing: at least 180 days for the change of address tool, and generally at least a year for a move. People and other sites follow old links for much longer. An abandoned domain can be bought by someone else, who then receives your visitors and your mail.

**The old domain still needs looking after:**

- **A valid certificate.** The browser completes the TLS handshake before it sees the redirect, so an expired certificate breaks every old `https://` link.
- **Working mail**, for as long as anyone may write to the old addresses.

**A new domain is also a new origin.** Cookies and local storage do not come along, so visitors are signed out and preferences are lost. Passkeys are bound to the old domain, unless [`/.well-known/webauthn`](/spec/well-known/webauthn/) on it lists the new one.

This site has nothing to point at here: a move is an event, not something a page can serve.

## Common mistakes

- Redirecting every old URL to the home page.
- Using temporary redirects (`302`) for a permanent move.
- Launching with the staging site's `noindex` or `Disallow: /` still in place.
- Forgetting images and downloads, which have links and search traffic of their own.
- Removing the redirects, or letting the old domain lapse, once traffic to it looks low.
- Blocking the old site in `robots.txt`. Crawlers then never see the redirects.

## Verification

Run the list of old URLs through a script and check the first response of each one:

```sh
while read -r url; do
  curl -s -o /dev/null -w '%{http_code} %{url_effective} -> %{redirect_url}\n' "$url"
done < old-urls.txt
```

Every line should show `301` or `308` with the intended target, or `404` or `410` for content you dropped on purpose. Then request the targets: each should return `200` directly, with a canonical that names itself.

Repeat the check a few months later. Redirects are often lost in the next platform change.
