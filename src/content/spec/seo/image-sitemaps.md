---
title: "Image and video sitemap extensions"
slug: image-sitemaps
category: seo
summary: "Optional XML extensions that add image and video metadata to sitemap entries. Useful when media is loaded by JavaScript or hosted on a CDN that crawlers cannot reach by following links."
status: optional
order: 40
appliesTo: [all]
relatedSlugs: [xml-sitemaps, sitemap-index, structured-data]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Image sitemaps"
    url: "https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps"
    publisher: "Google Search Central"
  - title: "Video sitemaps and alternatives"
    url: "https://developers.google.com/search/docs/crawling-indexing/sitemaps/video-sitemaps"
    publisher: "Google Search Central"
  - title: "Video SEO Best Practices"
    url: "https://developers.google.com/search/docs/appearance/video"
    publisher: "Google Search Central"
  - title: "Video (VideoObject, Clip, BroadcastEvent) Schema Markup"
    url: "https://developers.google.com/search/docs/appearance/structured-data/video"
    publisher: "Google Search Central"
  - title: "Sitemaps XML format"
    url: "https://www.sitemaps.org/protocol.html"
    publisher: "sitemaps.org"
---

## What it is

Sitemaps support extensions for declaring images and videos associated with each page. They use additional XML namespaces alongside the standard `urlset`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>https://example.com/articles/csp</loc>
    <image:image>
      <image:loc>https://cdn.example.com/csp-hero.jpg</image:loc>
    </image:image>
    <image:image>
      <image:loc>https://cdn.example.com/csp-diagram.png</image:loc>
    </image:image>
  </url>
</urlset>
```

The video extension is similar (`xmlns:video`) and supports more metadata: `title`, `description`, `thumbnail_loc`, `content_loc`, and `player_loc`.

## Why it matters

Crawlers normally find images by parsing the HTML of pages they fetch. That is usually enough. The extensions only earn their keep when:

- **Media is loaded by JavaScript** and not in the initial HTML.
- **Media lives on a different host** (a CDN or media subdomain) that crawlers do not visit independently.
- **You publish a lot of original photography or video** and want crawlers to discover updates quickly.

For most marketing sites, plain `<img>` and `<video>` elements with good `alt` text and `<source>` declarations are enough. The extensions are an optimisation, not a baseline.

## How to implement

For images:

- Up to **1,000 images per `<url>` entry**.
- Each `<image:image>` needs only `<image:loc>`. Other fields (`caption`, `title`, `geo_location`, `license`) are accepted by some crawlers but are not widely used.
- Use the canonical image URL — the one the page actually loads. CDN URLs are fine.

For videos:

- Each `<video:video>` needs `thumbnail_loc`, `title`, `description`, and one of `content_loc` or `player_loc`.
- Keep titles under 100 characters and descriptions under 2,048.
- Add `duration` in seconds where possible.

For both, prefer to **add them to existing page sitemaps** rather than create a separate image or video sitemap. That keeps the relationship between page and media explicit. If volume is too high, split into a dedicated `sitemap-images.xml` and reference it from your sitemap index.

## Getting a video indexed

A video sitemap helps a search engine find a video. It does not make the video eligible to appear as a video result. For Google, that depends mostly on the page:

- **Give the video its own page.** Google shows video results only for a watch page, whose main purpose is that one video. A trailer inside a review, or a clip on a product page, can support a text result but not a video result.
- **Have the player in the rendered HTML without a click.** Use `<video>`, `<iframe>`, `<embed>` or `<object>`. Google does not swipe, click or type to load one. A placeholder that loads the player on click is a good way to save bytes elsewhere, but not on the watch page.
- **Keep the thumbnail and video URLs stable.** Some CDNs issue addresses that soon expire. Google warns that it may not be able to index a video whose thumbnail URL changes too often.
- **Describe it with `VideoObject`** [structured data](/spec/seo/structured-data/). `name`, `thumbnailUrl` and `uploadDate` are required. Add `contentUrl`, the address of the video file itself, or `embedUrl`, the address of the player.

```json
{
  "@context": "https://schema.org",
  "@type": "VideoObject",
  "name": "How to bleed a radiator",
  "description": "Remove trapped air from a radiator in five minutes.",
  "thumbnailUrl": "https://example.com/media/radiator.jpg",
  "uploadDate": "2026-05-12T09:00:00+01:00",
  "contentUrl": "https://example.com/media/radiator.mp4"
}
```

The structured data and the sitemap carry much of the same information, and Google accepts either. If you use both, give them the same thumbnail URL.

This site ships none of this: we publish no video.

## Common mistakes

- Listing images that are not actually used on the page in `<loc>`. Crawlers cross-check.
- Pointing `<image:loc>` at a redirect or a 404.
- Forgetting the `xmlns:image` or `xmlns:video` namespace declaration on `<urlset>`.
- Listing a video in the sitemap whose page only mentions it in passing, and expecting a video result.
- Treating these as a ranking lever. They help discovery, not ranking.

## Verification

- Validate the sitemap against the extension XSDs.
- In Search Console, check the Sitemaps report for parsed image and video counts.
- For video, check Search Console's video indexing report, and confirm with URL Inspection that the player is in the rendered HTML.
- Test that each `<image:loc>` returns `200 OK` with an image `Content-Type`.
