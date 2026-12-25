---
title: "Pagination and infinite scroll"
slug: pagination
category: seo
summary: "Give every page of a long list its own URL, link the pages with real links, and let each one be its own canonical. Infinite scroll and \"Load more\" need the same URLs underneath."
status: recommended
order: 52
appliesTo: [all]
relatedSlugs: [canonical-url, url-structure, internal-linking, server-side-rendering, soft-404]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Living Standard — Sequential link types"
    url: "https://html.spec.whatwg.org/multipage/links.html#sequential-link-types"
    publisher: "WHATWG"
  - title: "Pagination Best Practices for Google"
    url: "https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading"
    publisher: "Google Search Central"
  - title: "Fix Lazy-Loaded Website Content"
    url: "https://developers.google.com/search/docs/crawling-indexing/javascript/lazy-loading"
    publisher: "Google Search Central"
  - title: "Managing crawling of faceted navigation URLs"
    url: "https://developers.google.com/crawling/docs/faceted-navigation"
    publisher: "Google Crawling Infrastructure"
---

## What it is

Pagination splits a long list (products, articles, comments, search results) into parts. There are three common interfaces for it:

- **Numbered pages**, with links to the next, the previous and specific pages.
- **"Load more"**, a button that appends the next batch.
- **Infinite scroll**, which appends the next batch when the reader nears the end.

The interface is a design choice. What matters to everything else on the web is whether each part of the list has a URL. `/articles?page=3` can be crawled, linked to, bookmarked and reopened. The third batch behind a button cannot.

Two beliefs about pagination are common and wrong:

- **"Page 2 is a duplicate of page 1."** It lists different items. Pointing its [canonical](/spec/foundations/canonical-url/) at page 1 tells search engines to disregard it.
- **"`rel="next"` and `rel="prev"` are how search engines understand pagination."** Google no longer uses them. They remain valid HTML, other search engines may read them, and a browser may treat `<link rel="next">` as a hint to connect to or prefetch the next page. They do not replace visible links.

## Why it matters

- **Crawlers do not click.** Google finds pages through the `href` of `<a>` elements. Its crawlers don't press buttons, and generally don't trigger scripts that need a user action. An item reachable only through "Load more" may never be found.
- **Readers lose their place.** Someone who scrolls through 200 items, opens one and goes back wants to land where they were. Without a URL for that position, a reload starts them at the top.
- **The footer moves out of reach.** With infinite scroll, contact details and legal links at the bottom of the page retreat each time new items load, and a keyboard user has to tab through every item on the way.

## How to implement

- **Give each page its own URL**, such as `/articles?page=3` or `/articles/page/3`. Not `#page=3`: Google ignores fragments, so every page would look like the first.
- **Link the pages in sequence** with `<a href>`, in the HTML the server sends. Every page links to the next one; linking back to the first page as well tells search engines where the list starts.
- **Make each page its own canonical.** The canonical of `?page=3` includes `?page=3`.
- **Use fixed page numbers**, not relative values such as `?from=yesterday`, so that a URL keeps pointing at the same part of the list.
- **Return `404` for pages that do not exist**, such as `?page=9999`, rather than an empty list with a `200` ([soft 404](/spec/seo/soft-404/)).

```html
<!-- On /articles?page=3 -->
<link rel="canonical" href="https://example.com/articles?page=3">

<nav aria-label="Pagination">
  <a href="/articles">1</a>
  <a href="/articles?page=2">2</a>
  <a href="/articles?page=3" aria-current="page">3</a>
  <a href="/articles?page=4">4</a>
  <a href="/articles?page=4">Next page</a>
</nav>
```

Page 1 keeps its plain URL. Do not link to `/articles?page=1` as well, or redirect it if you do.

**For "Load more" and infinite scroll, build the pages first** and add the behaviour on top. Make "Load more" a link to the next page that a script intercepts. When a new batch becomes the main thing on screen, update the address bar through the History API. `history.replaceState()` suits this well: `pushState()` adds a history entry for every batch, and the reader then has to press Back once for each of them.

If the page has a footer worth reaching, prefer "Load more" to infinite scroll.

This site does not ship it: the checklist and the changelog are each a single page.

## Common mistakes

- Pointing the canonical of every page at page 1.
- Setting `noindex` on page 2 and beyond to "avoid duplicates".
- Building "Load more" as a `<button>` with no paginated URLs behind it.
- Changing the URL while scrolling, but serving page 1 when that URL is opened directly.
- Letting every filter and sort order multiply the paginated URLs. Keep variants of the same list out of the index.

## Verification

- Switch off JavaScript and open the list. You should be able to reach the last item through links alone.
- Check a later page: `curl -s 'https://example.com/articles?page=3' | grep -i canonical` should show the URL of page 3.
- `curl -sI 'https://example.com/articles?page=9999'` should return `404`.
- On an infinite list, scroll down a few batches, copy the URL into a private window, and confirm that the same items appear.
