---
title: "Reflow and text resizing"
slug: reflow-and-text-resizing
category: accessibility
summary: "People enlarge pages to read them. Content must survive 200% text, 400% zoom (a viewport 320 CSS pixels wide), wider text spacing and either screen orientation without clipping, overlap or sideways scrolling."
status: required
order: 17
appliesTo: [all]
relatedSlugs: [meta-viewport, container-queries, focus-not-obscured, data-tables, mobile-form-inputs]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.3.4", "1.4.4", "1.4.10", "1.4.12"]
sources:
  - title: "WCAG 1.4.10 — Reflow (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/reflow.html"
    publisher: "W3C"
  - title: "WCAG 1.4.4 — Resize Text (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html"
    publisher: "W3C"
  - title: "WCAG 1.4.12 — Text Spacing (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html"
    publisher: "W3C"
  - title: "WCAG 1.3.4 — Orientation (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/orientation.html"
    publisher: "W3C"
---

## What it is

Four WCAG criteria, all Level AA, ask the same question from different sides: does the page still work when a reader changes how it is displayed?

- **1.4.4 Resize Text.** Enlarging text to 200% without assistive technology must preserve content and functionality. This criterion exempts captions and images of text.
- **1.4.10 Reflow.** In a viewport 320 CSS pixels wide, nobody has to scroll in two directions to read.
- **1.4.12 Text Spacing.** Wider line, paragraph, letter and word spacing does not clip text or make it overlap.
- **1.3.4 Orientation.** The page works in portrait and in landscape.

The 320 pixels are not about old phones. A window 1280 pixels wide, zoomed to 400%, has a viewport of 320 CSS pixels. For text that scrolls horizontally, such as vertical Japanese, the limit is a height of 256 CSS pixels instead.

### Allowing zoom is not surviving it

A [viewport tag](/spec/foundations/meta-viewport/) that permits zooming only lets the reader try. If the enlarged page then cuts off a heading or pushes half of each line off screen, it still fails. The two are separate checks.

Apply all four spacing changes together. For languages and scripts that do not use a particular spacing property, test the properties that apply. It does not ask you to *use* those spacings. It asks that nothing breaks when a reader applies them through a browser extension or their own stylesheet.

## Why it matters

People with low vision enlarge pages as a matter of course. If lines do not wrap, they have to pan right and back again for every single line, and lose their place doing it. Some readers with dyslexia widen the spacing to read faster. Someone whose tablet is fixed to a wheelchair cannot turn it because your page asks them to.

## How to implement

- **Let text set the height.** Use `min-height`, not `height`, on anything that holds text. A fixed height with `overflow: hidden` is the usual cause of clipped headings and buttons.
- **Do not size text in viewport units alone.** `font-size: 4vw` shrinks as fast as the reader zooms in, so the text never grows. Add a relative part, as in `calc(1rem + 1vw)`.
- **Collapse to one column** before 320 pixels, and avoid fixed widths and large `min-width` values.
- **Let long strings break.** `overflow-wrap: anywhere` stops one long URL from widening the page.
- **Release sticky bars when space is short.** At 400% zoom a sticky header can fill most of the screen. Make it sticky only above a minimum height:

```css
@media (min-height: 30rem) {
  .site-header {
    position: sticky;
    top: 0;
  }
}
```

- **Contain what cannot wrap.** Maps, diagrams, video and data tables may scroll in two directions. The exception covers only that part, and not the text inside an individual table cell. Put a wide table in its own scrolling container, so that the paragraphs around it still fit.
- **Hide nothing for good.** Moving navigation behind a menu button at narrow widths is fine. Removing it is not.
- **Support both orientations.** Do not show a "please rotate your device" screen, and leave `orientation` out of the [web app manifest](/spec/resilience/pwa-manifest/) unless one orientation is essential, as it is for a piano keyboard.

This site wraps its text at 320 pixels, stops its header from sticking when the window is less than 30rem high, and does not lock the orientation.

## Common mistakes

- Testing on a phone and calling it done. A zoomed desktop window is narrow *and* very short, so sticky bars and dialogs that fit on a phone fill the screen.
- A cookie banner or chat button that covers most of the page at 400%.
- Truncating text with an ellipsis and offering no way to read the rest.
- Giving smaller viewports smaller text, so that zooming never doubles its size.

## Verification

- Set the browser window to 1280 pixels wide and zoom to 400%. Read a full page. You should only scroll down.
- Check every step from 100% to 200%, not just the end points: layouts tend to break just before a breakpoint.
- Apply the four Text Spacing values and look for text that is cut off or overlaps:

```css
* {
  line-height: 1.5 !important;
  letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important;
}
p {
  margin-bottom: 2em !important;
}
```

- Rotate a phone on each template, including any video player or form.
