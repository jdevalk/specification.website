---
title: "Machine-readable formats"
slug: machine-readable-formats
category: agent-readiness
summary: "Offer JSON, CSV, RSS, or plain markdown endpoints alongside HTML where it makes sense. Agents and feed readers prefer typed data over scraped HTML."
status: recommended
order: 70
appliesTo: [all]
relatedSlugs: [agent-readiness-overview, markdown-source-endpoints, llms-txt, llms-full-txt, xml-sitemaps]
updated: "2026-12-29T00:00:00.000Z"
sources:
  - title: "RSS 2.0 Specification"
    url: "https://www.rssboard.org/rss-specification"
    publisher: "RSS Advisory Board"
  - title: "JSON Feed 1.1"
    url: "https://www.jsonfeed.org/version/1.1/"
    publisher: "JSON Feed"
  - title: "RFC 4180 — Common Format and MIME Type for Comma-Separated Values (CSV) Files"
    url: "https://www.rfc-editor.org/rfc/rfc4180.html"
    publisher: "IETF"
  - title: "Is It Agent Ready?"
    url: "https://isitagentready.com/"
    publisher: "Is It Agent Ready?"
---

## What it is

A machine-readable format is a representation of your content designed to be consumed by software rather than rendered for humans. HTML is the universal default, but for lists, feeds, and structured records it is the wrong shape. JSON, RSS, Atom, and plain markdown are better.

Most sites already publish one without thinking about it: `sitemap.xml`. Adding a feed and an optional JSON endpoint covers the cases agents and aggregators care about most.

```xml
<!-- /feed -->
<rss version="2.0">
  <channel>
    <title>Example Corp Blog</title>
    <link>https://example.com/blog</link>
    <description>Notes on building things.</description>
    <item>
      <title>Setting up CSP</title>
      <link>https://example.com/blog/csp</link>
      <pubDate>Tue, 12 May 2026 10:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>
```

```json
// /index.json
{
  "version": "https://jsonfeed.org/version/1.1",
  "title": "Example Corp Blog",
  "home_page_url": "https://example.com/blog",
  "feed_url": "https://example.com/index.json",
  "items": [
    {
      "id": "https://example.com/blog/csp",
      "url": "https://example.com/blog/csp",
      "title": "Setting up CSP",
      "date_published": "2026-05-12T10:00:00Z",
      "content_html": "<p>...</p>"
    }
  ]
}
```

## Why it matters

- Agents that need a list of recent posts can fetch one URL instead of scraping a paginated index.
- Feed readers, archive tools, and notification services have decades of support for RSS and Atom.
- JSON Feed is friendlier to modern toolchains and easier to extend.
- For documentation, exposing a `.md` next to each `.html` gives agents the source without HTML extraction.

The cost is small and the upside compounds: every consumer that does not have to parse HTML is one less source of bad quotes.

## How to implement

- **Sitemap.** Every site should have one — see [XML sitemaps](/spec/seo/xml-sitemaps/).
- **A feed.** Publish RSS 2.0 or Atom at a discoverable URL such as `/feed`, `/feed.xml`, or `/rss.xml`. Optionally publish a JSON Feed at `/feed.json` or `/index.json`. Link both from `<head>`:

  ```html
  <link rel="alternate" type="application/rss+xml" title="Blog" href="/feed.xml">
  <link rel="alternate" type="application/feed+json" title="Blog" href="/feed.json">
  ```

  JSON Feed has its own media type, `application/feed+json`. Use it in the link and as the file's `Content-Type`. Feed readers should also accept `application/json` as a fallback, but that type does not say the file is a feed. See [feed discovery](/spec/foundations/feed-discovery/).

- **Markdown sources.** For documentation, serve `page.md` alongside `page.html` — see [Per-page Markdown source endpoints](/spec/agent-readiness/markdown-source-endpoints/) for the full pattern, including `Accept: text/markdown` content negotiation done correctly with `Vary: Accept`.
- **Content negotiation.** Powerful, but easy to misuse. Always set `Vary: Accept` on every representation, otherwise caches will pin the wrong one for every subsequent visitor. When the formats are very different (HTML vs JSON), distinct URLs are usually simpler.
- **Stable schemas.** Once published, treat the field names as a contract — same rule as URLs.

### Offering a whole list as data

A feed carries what is new. If your site is, or contains, a complete list of records (products, locations, events, checks), also offer the full list as one file, so nobody has to scrape the pages or page through a feed that stops at the latest twenty items.

- **JSON for programs.** It keeps lists and nesting intact. Serve it as `application/json`, in UTF-8 and without a byte order mark, both of which [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259.html#section-8.1) requires.
- **CSV for spreadsheets.** It is flat, so join lists into one field with a separator that cannot occur in the values. [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180.html) describes the common format: a header line, CRLF line ends, double quotes around any field that contains a comma, quote or line break, and a quote inside a field written twice. Serve it as `text/csv; charset=utf-8; header=present`.
- **Generate both from the source of the pages.** A file exported by hand is out of date after the next edit.
- **Give each record a stable identifier, its canonical URL and the date it last changed**, so a consumer can match records and spot changes between two downloads.
- **Put a version in the URL**, such as `/export/v1/`. CSV has nowhere else to state one. Adding a field is safe; renaming or removing one breaks whoever reads it, so publish that as a new version and keep the old one running.
- **State the licence and allow cross-origin reads** with `Access-Control-Allow-Origin: *`, if the data is public and carries no personal data.

This site ships it: the whole [checklist](/checklist/) is available as [JSON](/export/v1/checklist.json) and [CSV](/export/v1/checklist.csv), advertised from the page and from the [api-catalog](/spec/well-known/api-catalog/).

## Common mistakes

- Truncating feed items to a one-line teaser. If you want agents to quote you fairly, give them the full content.
- Forgetting to update `pubDate` or `date_published`, so readers think nothing has changed.
- Letting the feed go stale because the CMS export broke quietly. Monitor it.
- Building CSV by joining values with commas. The first title that contains a comma or a quote shifts every column after it.
- Mixing absolute and relative URLs inside feed items. Use absolute everywhere.

## Verification

- Validate RSS at [validator.w3.org/feed](https://validator.w3.org/feed/).
- Validate JSON Feed against the [spec](https://www.jsonfeed.org/version/1.1/).
- Fetch each data file with `curl -I` and check the `Content-Type`. Parse the CSV with a real parser and check that every row has as many fields as the header.
- Subscribe to your own feed in a reader and confirm new posts appear.
