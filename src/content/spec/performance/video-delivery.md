---
title: "Video delivery"
slug: video-delivery
category: performance
summary: "Compress video and size it for the screen, fetch nothing until it is needed, reserve its space in the layout, and replace animated GIFs with short muted videos."
status: recommended
order: 25
appliesTo: [all]
relatedSlugs: [lazy-loading, image-optimization, core-web-vitals, captions-and-transcripts, reduced-motion, image-sitemaps]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — 4.8.11 Media elements"
    url: "https://html.spec.whatwg.org/multipage/media.html#media-elements"
    publisher: "WHATWG"
  - title: "Video performance"
    url: "https://web.dev/learn/performance/video-performance"
    publisher: "web.dev"
  - title: "Replace animated GIFs with video for faster page loads"
    url: "https://web.dev/articles/replace-gifs-with-videos"
    publisher: "web.dev"
  - title: "Page Weight — 2025 Web Almanac"
    url: "https://almanac.httparchive.org/en/2025/page-weight"
    publisher: "HTTP Archive"
---

## What it is

Video delivery is about what a `<video>` element costs the visitor: how large the file is, and when the browser starts to download it. It covers video you host yourself. For a player embedded from another site, see [lazy loading](/spec/performance/lazy-loading/).

```html
<video controls preload="none" poster="talk.webp" width="1280" height="720">
  <source src="talk.webm" type="video/webm">
  <source src="talk.mp4" type="video/mp4">
</video>
```

Two assumptions make video expensive. The first is that a video nobody plays costs nothing. Without a `preload` attribute the browser decides what to fetch, and with `autoplay` it can start downloading at once, even when the video is far below the visible area. The second is that an animated GIF is the light option because it is "only an image". It is usually much larger than the same clip as video.

## Why it matters

Where a page has video, it tends to be the largest thing on it. In the 2025 Web Almanac, the median mobile home page with video transfers 512 KB of it, and one in ten transfers more than 6 MB. Across all pages with video, the median rose 28% in a year.

That cost falls on people with slow connections or limited data. It also affects [Largest Contentful Paint](/spec/performance/core-web-vitals/): a poster image or the first frame of a video can be the largest element on the page.

## How to implement

**Do not fetch what may never be played.** If the visitor has to press play, use `preload="none"` with a `poster` image. Use `preload="metadata"` if the player needs to show the duration first. The attribute is a hint, so check what browsers do with it.

**Lazy-load video below the first screen.** `loading="lazy"` also defers the poster, the metadata and autoplay until the video is near the viewport. Support is limited: Chrome and Edge have it since version 150 (June and July 2026), while Firefox and Safari do not have it by default as of December 2026. They ignore the attribute, so keep `preload="none"` beside it.

**Offer a modern format first.** The browser takes the first `<source>` it can play. List the smaller file first, such as AV1 or VP9 in WebM, and end with H.264 in MP4, which plays everywhere.

**Match the video to the screen.** Do not send a 4K file to a player 800 pixels wide. For a decorative clip, `media` on `<source>` can offer phones a smaller file; the browser chooses once, when the video loads.

**Remove audio nobody will hear.** `muted` silences the sound but still downloads it. Export a silent clip without an audio track.

**Set `width` and `height`** so the layout does not shift when the video arrives.

**Replace animated GIFs with video.** In web.dev's example, a 3.7 MB GIF became a 551 KB MP4 and a 341 KB WebM. These attributes give the same behaviour:

```html
<video autoplay loop muted playsinline width="640" height="360">
  <source src="demo.webm" type="video/webm">
  <source src="demo.mp4" type="video/mp4">
</video>
```

A moving clip needs the same care whatever the format. Anything that starts by itself and runs for more than five seconds needs a way to pause it, and should stay still for people who ask for [reduced motion](/spec/accessibility/reduced-motion/). An `<img>` GIF offers neither. If the clip carries information, describe it in text; if it has speech, provide [captions and a transcript](/spec/accessibility/captions-and-transcripts/).

This site does not ship video: it has nothing that text does not explain better.

## Common mistakes

- **Autoplaying a background video on every device**, including phones where the design hides it.
- **Uploading the editor's export**, at a resolution and bitrate meant for an archive.
- **Listing MP4 before WebM.** Every browser stops at the MP4, and the smaller file is never used.
- **`preload="auto"` on a page with several videos.**
- **An unoptimised poster**, which can outweigh the rest of the page before anyone presses play.
- **Leaving out the poster with `preload="none"`**, so the visitor sees an empty box.

## Verification

- DevTools → Network → filter by **Media**, then reload without touching the page. A video that waits for a click should transfer nothing.
- Repeat it in Firefox and Safari, which do not support lazy-loaded video.
- Filter by **Img** and look for GIFs. Lighthouse's "Improve image delivery" insight also suggests video for large ones.
- Compare the video's own dimensions (`videoWidth` in the console) with the size it is shown at.
