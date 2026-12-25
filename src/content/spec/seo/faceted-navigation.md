---
title: "Faceted navigation and filter URLs"
slug: faceted-navigation
category: seo
summary: "Filters and sort orders can turn one list into millions of URLs. Decide which combinations deserve to be found, keep crawlers out of the rest with robots.txt, and return 404 for combinations that match nothing."
status: recommended
order: 54
appliesTo: [all]
relatedSlugs: [robots-txt, meta-robots, canonical-url, url-structure, soft-404, no-vary-search]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9309 — Robots Exclusion Protocol"
    url: "https://www.rfc-editor.org/rfc/rfc9309.html"
    publisher: "IETF"
  - title: "Managing crawling of faceted navigation URLs"
    url: "https://developers.google.com/crawling/docs/faceted-navigation"
    publisher: "Google Crawling Infrastructure"
  - title: "Crawl Budget Management"
    url: "https://developers.google.com/crawling/docs/crawl-budget"
    publisher: "Google Crawling Infrastructure"
---

## What it is

Faceted navigation lets visitors narrow a list by its properties: colour, size, price, date, location. Most sites store the choices in the URL:

```
https://example.com/shoes?colour=green&size=42&sort=price
```

Each combination is a new URL. Ten filters with five values each, all optional and usable together, already give 6¹⁰ combinations: more than 60 million URLs for one list, before sorting and paging. A crawler cannot tell which of them are useful without fetching them.

**Applies only if your site has filters or sort orders that change the URL.**

The usual mistake is to reach for the wrong control. `noindex` and `rel="canonical"` **do not stop crawling**: a crawler has to fetch the page to see them. `robots.txt` does stop crawling, and for the same reason it hides any `noindex`, canonical or `404` on the URLs it blocks.

| Control | Saves the crawl | Keeps it out of the index |
| --- | --- | --- |
| `robots.txt` disallow | Yes | Mostly; a blocked URL that others link to can still be listed without its content |
| `noindex` | No | Yes |
| `rel="canonical"` | Slowly, over time | Usually; it is a hint |
| `rel="nofollow"` on filter links | Only if every link to the URL has it | No |

## Why it matters

- **New pages are found later.** Time a crawler spends on filter permutations is time not spent on your products or articles.
- **You pay for every request.** Filtered pages are rarely cached and often need an expensive query, so a crawler working through them can slow the site down for visitors.
- **It is common.** Google calls faceted navigation "[by far the most common source of overcrawl issues site owners report to us](https://developers.google.com/search/blog/2024/12/crawling-december-faceted-nav)".

## How to implement

**First decide which combinations people search for.** "Green running shoes" may deserve a page. "Green, size 42, under €80, sorted by newest" does not. Give the few worthwhile ones a clean URL, a title of their own and an ordinary link. Treat the rest as an interface, not as content.

**Keep crawlers out of the rest.** In most cases that means [`robots.txt`](/spec/seo/robots-txt/):

```txt
User-agent: *
Disallow: /*?*colour=
Disallow: /*?*size=
Disallow: /*?*sort=
```

The `*` wildcard is part of RFC 9309. Rules match text, not parameter names, so `size=` also blocks `pagesize=`; check your other parameters before you publish.

Every item must stay reachable without filters, through the plain list, its pages and the sitemap. Links on a blocked page are never seen.

An alternative is to keep the filters in the URL fragment (`/shoes#colour=green`). Google generally ignores fragments, so no extra URLs exist for it. The cost is that the server never sees the choice, and a script has to apply it.

**If filtered URLs are already indexed**, blocking them straight away means crawlers never see that they should go. Serve `noindex` or `404` first, wait until they have dropped out, then add the block.

**For the URLs you do want crawled:**

- **Separate parameters with `&`.** Crawlers have trouble recognising commas, semicolons and brackets as separators.
- **Keep one order.** `?colour=green&size=42` and `?size=42&colour=green` should not both circulate. Generate links in a fixed order, and do not let the same filter appear twice.
- **Return `404` when a combination matches nothing**, or makes no sense. Answer at the URL that was requested, without a redirect to a general error page. The page itself can still show the filters, so that a visitor can remove one.
- **Point sort orders at the unsorted list** with [`rel="canonical"`](/spec/foundations/canonical-url/).

This site does not ship it: it has no filters that change the URL.

## Common mistakes

- Combining a `robots.txt` block with `noindex` on the same URLs. The `noindex` is never read.
- Linking to every filter value on every filtered page, so that each one opens the way to hundreds more.
- Showing "0 results" with a `200`, which makes every impossible combination a [soft 404](/spec/seo/soft-404/).
- Blocking all query strings and taking paginated lists down with them.

## Verification

- Look in your server logs for crawler requests that contain a filter parameter. Compare their number with requests for real pages.
- Test a filtered URL, a paginated URL and an item URL against your `robots.txt`. Only the first should be blocked.
- Request a combination that cannot exist and confirm the status: `curl -sI 'https://example.com/shoes?colour=green&size=999'` should return `404`.
- In Search Console, check the Page Indexing report for filter parameters among the indexed URLs.
