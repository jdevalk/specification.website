---
title: "Iframe titles"
slug: iframe-titles
category: accessibility
summary: "Give every <iframe> a title attribute that says what is inside it. Without one, a screen-reader user has to enter each embed to find out what it is."
status: required
order: 75
appliesTo: [all]
relatedSlugs: [title, lazy-loading, third-party-scripts, frame-ancestors, aria-usage]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  partly: ["4.1.2"]
sources:
  - title: "H64: Using the title attribute of the iframe element"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/html/H64"
    publisher: "W3C"
  - title: "WCAG 4.1.2 — Name, Role, Value (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html"
    publisher: "W3C"
  - title: "HTML Accessibility API Mappings 1.0"
    url: "https://www.w3.org/TR/html-aam-1.0/"
    publisher: "W3C"
  - title: "MDN — <iframe>"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe"
    publisher: "MDN"
---

## What it is

An `<iframe>` puts one document inside another. Its `title` attribute gives the frame a name, which screen readers announce when the user reaches it:

```html
<iframe
  src="https://maps.example/embed?id=4711"
  title="Map showing our Utrecht office"
  width="600"
  height="400"
  loading="lazy"></iframe>
```

Three things look as if they already do this job, and do not:

- **The `name` attribute** is a target for links, forms and scripts. It is never presented to the user.
- **The `<title>` inside the embedded page** names that document, not the frame around it. Both should be there: one tells users which frame to enter, the other tells them where they are once inside.
- **A heading or caption next to the frame** is only a visual label. Nothing connects it to the frame, unless you point `aria-labelledby` at it.

This is one of the few places where `title` is the right attribute. On most other elements it produces a tooltip that keyboard and touch users never see.

## Why it matters

A sighted visitor sees at a glance that an embed is a map, a video or a payment form. A screen-reader user hears that there is a frame, and has to go in to learn what it holds. On a page with several embeds that is slow and confusing, all the more when the frame contains a player with a dozen controls of its own.

WCAG 4.1.2 (Level A) requires a name for user interface components, and W3C lists the `title` attribute as a way to give frames theirs.

## How to implement

- **Describe the content, not the container.** "Map showing our Utrecht office", not "iframe" or "Google Maps embed".
- **Make each title distinct.** Three videos on a page need three titles, such as "Video: assembling the frame".
- **Write it in the language of the page.**
- **Check pasted embed code.** The provider may leave out the title, or fill in something generic such as "Video player". Replace it.
- **Take frames that hold nothing for the user out of the way.** A frame that exists only for a script needs no title if it is hidden from everyone with the `hidden` attribute or `display: none`. Do not put `aria-hidden="true"` on a frame that can still receive focus.
- **Give your own embeddable pages a proper `<title>`**, for the people who enter the frame.

This site does not embed any frames, so it has none to title.

## Common mistakes

- Leaving the title out because a caption sits above the frame.
- Using the file name, the URL or the provider's name.
- Repeating one title for every embed on the page.
- Setting the title in the template once, so that every article's video is called "Video".

## Verification

- Search the rendered page for `<iframe` and read each title on its own. It should tell you what is inside. Do this in the browser's developer tools, because many embeds are added by scripts and never appear in the page source.
- Run an automated accessibility checker. It finds missing titles, but it cannot judge whether a title is any good.
- List the frames with a screen reader and check that you can tell them apart.
