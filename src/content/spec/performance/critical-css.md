---
title: "Critical CSS and render-blocking resources"
slug: critical-css
category: performance
summary: "Inline the CSS needed for above-the-fold content and defer the rest. Render-blocking resources in <head> are the single biggest cause of slow first paint."
status: recommended
order: 80
appliesTo: [all]
relatedSlugs: [core-web-vitals, font-loading, preload-prefetch-preconnect, content-security-policy]
updated: "2027-01-02T00:00:00.000Z"
sources:
  - title: "HTML Living Standard — Render-blocking mechanism"
    url: "https://html.spec.whatwg.org/multipage/dom.html#render-blocking-mechanism"
    publisher: "WHATWG"
  - title: "web.dev — Extract critical CSS"
    url: "https://web.dev/articles/extract-critical-css"
    publisher: "web.dev"
  - title: "web.dev — Defer non-critical CSS"
    url: "https://web.dev/articles/defer-non-critical-css"
    publisher: "web.dev"
  - title: "MDN — Render-blocking resources"
    url: "https://developer.mozilla.org/en-US/docs/Glossary/Render_blocking"
    publisher: "MDN"
  - title: "Chrome for Developers — Render-blocking requests"
    url: "https://developer.chrome.com/docs/performance/insights/render-blocking"
    publisher: "Google"
---

## What it is

A render-blocking resource is one the browser must fetch and parse before it can paint pixels. By default, every `<link rel="stylesheet">` and every synchronous `<script>` in `<head>` blocks rendering.

**Critical CSS** is the subset of your stylesheet needed to render the visible part of the page on first load. Inlined in a `<style>` tag in `<head>`, it lets the browser paint without waiting for the full stylesheet.

```html
<head>
  <style>/* styles for above-the-fold content */</style>
</head>
<body>
  <!-- page content -->
  <link rel="stylesheet" href="/site.css">
</body>
```

## Why it matters

A typical site stylesheet is 100–300KB. On a slow connection, fetching it adds 500ms+ before any pixel appears. That delay shows up directly as poor LCP and First Contentful Paint. Render-blocking JavaScript is even worse — it blocks both parsing and rendering.

Inlining the critical CSS removes one round-trip from the critical path. The non-critical CSS still loads, but in parallel with rendering rather than ahead of it.

## How to implement

**Identify above-the-fold styles.** Tools such as `critical`, `penthouse`, and `beasties` (the maintained successor to `critters`) parse the rendered page and extract only the rules used in the initial viewport. Build-time generation is fine; per-page is better.

**Inline in `<head>`.** Aim for the HTML up to and including the inlined CSS to stay under ~14KB _after compression_. That is roughly what a server can send in the first round trip of a new connection (ten packets), before it has to wait for the browser to acknowledge them.

**Load the rest without blocking.** Only stylesheets in `<head>` hold back the first paint. One placed at the end of `<body>`, as above, lets the browser paint the content before it first. It needs no JavaScript.

You will often see this pattern instead:

```html
<link rel="preload" href="/site.css" as="style" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="/site.css"></noscript>
```

It starts the download earlier, but `onload` is an inline event handler, and a strict [Content Security Policy](/spec/security/content-security-policy/) blocks those. The stylesheet then downloads and is never applied. The `<noscript>` fallback does not help, because JavaScript is switched on. Use it only if your policy allows inline handlers, which it should not.

**Move JavaScript out of the critical path.** Add `defer` or `type="module"` to script tags. Both fetch in parallel and execute after parsing:

```html
<script src="/app.js" defer></script>
<script type="module" src="/app.mjs"></script>
```

Use `async` only for truly independent third-party scripts.

**Don't block on third-party CSS.** Webfont providers, analytics dashboards, and chat widgets that drop a stylesheet in `<head>` add an unknown origin to your critical path. Self-host or load asynchronously.

**Watch the `media` attribute.** `<link rel="stylesheet" media="print">` does not block rendering. Useful for splitting print styles out.

## Common mistakes

- Inlining the entire stylesheet. The HTML balloons; nothing is cacheable across pages.
- Using the `onload` swap on a site with a strict CSP. Everything below the fold stays unstyled, and the only clue is a console error.
- Using the `onload` swap without the `<noscript>` fallback. Visitors with JavaScript off get only the critical styles.
- Loading a synchronous `<script>` tag in `<head>` for analytics. Now analytics blocks your LCP.
- Critical CSS generated once for the homepage and reused everywhere. Article pages and product pages need different critical styles.
- Mistaking `async` for `defer`. `async` can execute mid-parse and block rendering.

## Verification

- DevTools → Performance → record a load. The "Render-Blocking" badge marks every blocking request.
- Lighthouse's "Render-blocking requests" insight lists them with estimated savings. (Before Lighthouse 13 this was the "Eliminate render-blocking resources" audit.)
- View source: no non-critical `<link rel="stylesheet">` should sit in `<head>`; every `<script>` in `<head>` should have `defer` or `async`.
