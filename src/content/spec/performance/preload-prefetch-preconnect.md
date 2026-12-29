---
title: "Preload, prefetch, preconnect"
slug: preload-prefetch-preconnect
category: performance
summary: "Resource hints let you tell the browser what is coming. Preload late-discovered images and critical fonts, raise the priority of the LCP image, preconnect to third-party origins, prefetch the next navigation."
status: recommended
order: 40
appliesTo: [all]
relatedSlugs: [resource-hints, early-hints, core-web-vitals, font-loading]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — 2.5.9 Fetch priority attributes"
    url: "https://html.spec.whatwg.org/multipage/urls-and-fetching.html#fetch-priority-attributes"
    publisher: "WHATWG"
  - title: "MDN — <link>: The External Resource Link element"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/link"
    publisher: "MDN"
  - title: "web.dev — Preload critical assets to improve loading speed"
    url: "https://web.dev/articles/preload-critical-assets"
    publisher: "web.dev"
  - title: "web.dev — Establish network connections early to improve perceived page speed"
    url: "https://web.dev/articles/preconnect-and-dns-prefetch"
    publisher: "web.dev"
  - title: "Optimize resource loading with the Fetch Priority API"
    url: "https://web.dev/articles/fetch-priority"
    publisher: "web.dev"
  - title: "MDN — rel=preload"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/preload"
    publisher: "MDN"
---

## What it is

Four `<link rel>` hints in the head tell the browser to start work earlier than the parser would:

- **preconnect** — open a TCP+TLS connection now, body comes later.
- **dns-prefetch** — resolve DNS only. The cheap fallback when preconnect is too aggressive.
- **preload** — fetch this exact resource now at high priority.
- **prefetch** — fetch this resource at low priority for a future navigation.

```html
<link rel="preconnect" href="https://cdn.example.com" crossorigin>
<link rel="dns-prefetch" href="https://analytics.example.com">
<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/hero.avif" as="image" fetchpriority="high">
<link rel="prefetch" href="/next-article" as="document">
```

## Why it matters

The browser only discovers resources as it parses HTML and CSS. By the time it sees a `<link rel="stylesheet">` that references a font, several round-trips have already passed. Hints move that discovery earlier — sometimes saving 200–500ms on the LCP element.

But a hint does not add bandwidth or make the connection faster. `preload` in particular is not an accelerate button. The pipe is fixed, so every byte it pulls forward is a byte something else waits for. It helps only a resource the parser would otherwise discover late, such as a font referenced from CSS or an LCP image injected by script. Preload something already visible early in the HTML and you gain nothing, because the preload scanner found it anyway. Preload a dozen things and they fight for the same bandwidth, starving the one request that sets your LCP. Hint the few late-discovered resources on the critical path, and nothing else.

## How to implement

**Put `fetchpriority="high"` on the LCP image.** Finding an image early and fetching it early are different things. The preload scanner finds an `<img>` in the HTML straight away, but Chrome starts images at low or medium priority and only raises them after layout shows that they are visible. The attribute skips that wait:

```html
<img src="/hero.avif" width="1200" height="600" alt="…" fetchpriority="high">
```

Use it on one image, or two at most: priority is relative, so raising everything raises nothing. In a carousel, set `high` on the first slide and `low` on the ones that start hidden. The attribute is a hint, and has been Baseline newly available since October 2024.

**Preload the LCP image only if the HTML does not contain it**, for example when it is a CSS background or a script inserts it. A preload fixes discovery, not priority, so it needs `fetchpriority="high"` as well.

**Preload critical fonts — selectively.** Fonts requested from inside CSS are discovered late, so preloading shortens the path: `as="font" type="font/woff2" crossorigin`. The `crossorigin` attribute is mandatory even for same-origin fonts. The preload competes with critical CSS for bandwidth though, so reserve it for fonts that style above-the-fold text, and always pair with `font-display: swap` or `optional` — see [Web font loading](/spec/performance/font-loading/) for the full tradeoff.

**Preconnect to third-party origins.** If you load images from a CDN, fonts from Google, or analytics from a third party, preconnect saves the TCP+TLS handshake (~100–300ms). Use `crossorigin` for resources fetched with CORS (fonts, fetch, modules).

**Use dns-prefetch as a fallback.** Older browsers and proxies sometimes ignore preconnect. Pair it with dns-prefetch:

```html
<link rel="preconnect" href="https://cdn.example.com" crossorigin>
<link rel="dns-prefetch" href="https://cdn.example.com">
```

**Prefetch the next likely page.** On a landing page, prefetch the obvious next step. The fetch happens at low priority and won't interfere with the current page.

## Common mistakes

- Preloading 10 things. They all fight for bandwidth and nothing wins.
- Forgetting `crossorigin` on font preloads — the browser then fetches the font twice.
- Preconnecting to origins you don't actually use.
- Preloading a stylesheet then forgetting to add `<link rel="stylesheet">`. The preload sits unused; Chrome logs a warning.
- Setting `fetchpriority="high"` on every image above the fold, or on one that is also `loading="lazy"`.
- Using prefetch for the LCP image of the current page. That is preload's job.

## Verification

- DevTools → Network → add the Priority column and look at the priority and start time of LCP and font requests. The LCP image should start at High, not change to it later.
- Chrome logs `<link rel="preload"> was preloaded using link preload but not used within a few seconds` for misused hints.
- Lighthouse "Preload key requests" and "Preconnect to required origins" surface missing hints.
