---
title: "Publication and updated dates"
slug: publication-dates
category: seo
summary: "Show a labelled published or updated date on content that ages, give the same date in the markup, structured data and sitemap, and change it only when the content changes."
status: recommended
order: 105
appliesTo: [all]
relatedSlugs: [structured-data, xml-sitemaps, structured-data-for-agents, feed-hygiene]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — The time element"
    url: "https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-time-element"
    publisher: "WHATWG"
  - title: "Sitemaps XML format"
    url: "https://www.sitemaps.org/protocol.html"
    publisher: "sitemaps.org"
  - title: "dateModified"
    url: "https://schema.org/dateModified"
    publisher: "schema.org"
  - title: "Add a Byline Date to Google Search Results"
    url: "https://developers.google.com/search/docs/appearance/publication-dates"
    publisher: "Google Search Central"
---

## What it is

A page can state its age in four places:

- **Visible text**, such as "Published 3 March 2026" or "Last updated 25 December 2026".
- **A `<time>` element** around that text, whose `datetime` attribute holds the same date in a machine-readable form.
- **Structured data**, as `datePublished` and `dateModified`.
- **The sitemap**, as `<lastmod>`.

They describe two different events. The published date is when the page first appeared and never changes. The updated date is when its content last changed.

The wrong belief is that a newer date makes a page fresher. A date is a claim about the content, and readers and search engines can both check it. Google uses `<lastmod>` only when it is "consistently and verifiably" accurate, and says no single factor decides the date it shows in results.

## Why it matters

- **Readers judge advice by its age.** Prices, laws, software instructions and news are only useful if you know when they were true. An undated page leaves the reader to guess.
- **Search results can show the date.** Google estimates a byline date from several signals. A clear, labelled date helps it choose the right one, instead of a date from a comment or a related article.
- **Crawlers use it to schedule visits.** Bing [says an accurate `<lastmod>`](https://blogs.bing.com/webmaster/2025/7/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search/) helps it recrawl what changed and skip what did not. A date that moves on every build tells it nothing.

## How to implement

Show the date near the title, with a label that says which date it is:

```html
<p>
  Published <time datetime="2026-03-03">3 March 2026</time>.
  Updated <time datetime="2026-12-25T09:30:00+01:00">25 December 2026</time>.
</p>
```

Repeat the same values in the page's [structured data](/spec/seo/structured-data/):

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "How to renew a passport",
  "datePublished": "2026-03-03",
  "dateModified": "2026-12-25T09:30:00+01:00"
}
```

- **Store each date once** and generate all four places from it. Dates that are typed in twice drift apart.
- **Write the month as a word, or use `2026-03-03`.** `03/04/2026` is April in some countries and March in others.
- **Include the offset when you include a time.** In HTML, a `datetime` without one is a local time with no fixed moment. Google reads an article time without an offset in the time zone of its crawler.
- **Change the updated date for a significant change**: the main content, the structured data or the links. Google gives a new copyright year as an example of a change that does not count.
- **Keep the published date when you revise a page.** If you replaced so much that the old date is misleading, show both.

Not every page needs a date. A contact page or a product category does not age in a way a reader needs to know about.

**This site ships it.** Every spec page shows an "Updated" date in a `<time>` element. That date, `dateModified` and the sitemap's `<lastmod>` all come from one field, which changes when the page's content does. We show no published date, because the question for a reference page is how current it is.

## Common mistakes

- Setting every page's date to today on each deploy.
- Using the time the sitemap was generated as `<lastmod>`. The sitemap protocol says it must be the date the page was modified.
- Showing one date and declaring another in structured data.
- Giving a future date, or the date of the event the article describes. Use `Event` markup for the event.
- Removing the date from old articles to hide their age. The reader then cannot tell whether to trust any of them.

## Verification

- Compare the visible date with the page source: `<time datetime>`, `datePublished` and `dateModified` name the same day.
- Find the page in your [XML sitemap](/spec/seo/xml-sitemaps/). Its `<lastmod>` matches the updated date.
- Deploy without editing any content and fetch the sitemap again. No `<lastmod>` has moved.
