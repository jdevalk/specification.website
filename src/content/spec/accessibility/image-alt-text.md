---
title: "Image alt text"
slug: image-alt-text
category: accessibility
summary: "Every <img> element must have an alt attribute. The value describes the image's purpose to screen readers, search engines, and anyone whose image fails to load."
status: required
order: 20
appliesTo: [all]
relatedSlugs: [semantic-html, link-text]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.1.1", "1.4.5"]
sources:
  - title: "WCAG 1.1.1 — Non-text Content (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html"
    publisher: "W3C"
  - title: "WCAG 1.4.5 — Images of Text (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/images-of-text.html"
    publisher: "W3C"
  - title: "Accessibility Checker — Image Missing Alternative Text"
    url: "https://equalizedigital.com/accessibility-checker/missing-alternative-text/"
    publisher: "Equalize Digital"
  - title: "W3C WAI — Alt Decision Tree"
    url: "https://www.w3.org/WAI/tutorials/images/decision-tree/"
    publisher: "W3C WAI"
---

## What it is

The `alt` attribute on `<img>` provides a text alternative for an image. Screen readers announce it, browsers display it when the image fails to load, and crawlers use it to understand the content. An `alt` is required on every `<img>`; the *value* depends on what the image does on the page.

## Why it matters

Images carry meaning. A product photo, a chart, an icon-only button, a decorative flourish — each plays a different role. Without an alt attribute, a screen-reader user hears the file name, or nothing at all, and loses that meaning. WCAG 1.1.1 is a Level A success criterion, which means failing it puts the page below the minimum bar.

## How to implement

Choose the alt value by asking what the image is doing on this page.

**Informative images** — convey content. Describe what is shown, in the context of the surrounding copy.

```html
<img src="bar-chart.png"
     alt="Sales by quarter: Q1 12k, Q2 18k, Q3 22k, Q4 30k.">
```

**Functional images** — act as a link or button. Describe the action, not the picture.

```html
<a href="/cart"><img src="cart.svg" alt="View basket"></a>
```

**Decorative images** — purely visual, add no information. Use an empty alt so assistive tech skips them.

```html
<img src="swirl.svg" alt="">
```

**Complex images** — charts, maps, infographics. Use a short alt plus a longer description nearby (a caption, a paragraph, or a `<figure>`/`<figcaption>` pair).

Two further rules:

- **Don't say "image of"** or "photo of". The screen reader already announces "graphic".
- **Don't use the file name.** "DSC_0142.jpg" is worse than no alt at all because users can't skip past it cleanly.

### Images of text

Good alt text does not make a picture of words acceptable. Alt text helps people who cannot see the image. It does nothing for someone who *can* see it but needs larger letters, other colours, a different font or more line spacing. They cannot change text that is baked into pixels. Nor can it be selected, or translated with the rest of the page.

WCAG 1.4.5 (Level AA) says to use real text wherever your technology can produce the same look. With web fonts and CSS that is nearly always: banners, buttons, quotes, headings. To put words over a photo, place HTML text on top of the image.

These are allowed:

- **Logotypes.** The lettering that forms part of a logo or brand name may be essential. Ordinary marketing copy beside it still needs real text.
- **Customisable text images** that let readers adjust the presentation to their needs.
- **Text whose exact look is the point**, such as a font sample or a scan of an old letter.
- **Pictures with substantial visual information beyond the words**, such as a labelled diagram. They still need alt text or a description.
- **Decorative images.** If a poster adds no information beyond nearby HTML, give it empty alt text. Keep the date, venue and booking link in the HTML.

For a logo, scan or poster, the alt text gives the words in the image. When the same text sits right next to it, a short alt that names the image is enough.

SVG can go either way. `<text>` elements in an inline SVG are real text. Letters converted to outlines are an image of text.

## Common mistakes

- Missing `alt` attribute entirely (different from `alt=""`).
- Decorative images with descriptive alts that interrupt the reading flow.
- Functional icon-only buttons with `alt=""`, leaving the button nameless.
- Duplicating the adjacent caption verbatim in the alt.
- Banners, opening hours or price lists published as an image, with the details only in the picture.
- Stuffing keywords into alt text for SEO.

## Verification

- Run an automated checker — Equalize Digital and axe both flag missing and suspicious alts.
- Disable images in the browser and read the page top to bottom. Does it still make sense?
- Inspect banners and buttons in the accessibility tree and the HTML. Check whether each word comes from text or from pixels. For an image of text, identify the exception that applies.
- Listen to the page with a screen reader; decorative images should be silent.
