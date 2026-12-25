---
title: "Web app manifest"
slug: pwa-manifest
category: resilience
summary: "A web app manifest is a small JSON file that tells browsers how the site should appear when installed — its name, icons, start URL, theme colour, and display mode."
status: recommended
order: 40
appliesTo: [all]
relatedSlugs: [offline-support, favicons]
updated: "2026-12-24T00:00:00.000Z"
sources:
  - title: "W3C — Web Application Manifest"
    url: "https://www.w3.org/TR/appmanifest/"
    publisher: "W3C"
  - title: "MDN — Web app manifest"
    url: "https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest"
    publisher: "MDN"
  - title: "web.dev — Add a web app manifest"
    url: "https://web.dev/articles/add-manifest"
    publisher: "web.dev"
  - title: "WICG — Web Install"
    url: "https://wicg.github.io/install-element/"
    publisher: "WICG"
---

## What it is

A web app manifest is a JSON document linked from the HTML head that describes how the site should behave when installed to a device's home screen or app launcher. It is declarative metadata and nothing more: it never runs, caches nothing, and intercepts no requests. What it unlocks is how the site looks and installs: installability, splash screens, themed UI, and maskable icons that render correctly on every platform. It does not make the site work offline. That is the job of a separate [service worker](/spec/resilience/offline-support/), and the two are independent despite both wearing the "PWA" label. You can ship either without the other.

Serve it at `/site.webmanifest` or `/manifest.webmanifest` and link it from the page:

```html
<link rel="manifest" href="/site.webmanifest">
```

## Why it matters

Without a manifest, browsers do not promote the site for installation. Some still let a user install any page by hand (Chrome, Edge on desktop, Safari on macOS), but the browser has to guess the name, icon and start page. With a manifest, the installed site gets a proper icon, a controlled start URL, and a window mode that can hide browser chrome. The same icons feed Android shortcuts, iOS home screen entries, Windows jump lists, and Chrome OS launchers.

The theme colour also lets browsers tint the status bar and the address bar to match the brand, which makes the site feel native even when it isn't installed.

## How to implement

A minimal manifest:

```json
{
  "id": "/",
  "name": "The Website Specification",
  "short_name": "WebSpec",
  "start_url": "/?utm_source=pwa",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#0b5fff",
  "icons": [
    {
      "src": "/icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-maskable.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

Chromium browsers [require these fields](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable#required_manifest_members) before they promote installation:

- `name` or `short_name` — one is enough, but ship both: the long form for splash screens, the short form for the home screen.
- `start_url` — usually `/`. Add a tracking parameter if you want to count installed launches separately.
- `display` — `standalone` hides browser chrome; `minimal-ui` keeps a tiny bar. `browser` opens in a regular tab and does not qualify.
- `icons` — at least one 192×192 and one 512×512 PNG.

`prefer_related_applications` must also be absent or `false`.

Three more are not required, but worth setting:

- `id` — a stable identity for the app, so changing `start_url` later does not make it look like a different app. Without one, browsers use `start_url`; if people have already installed your site, set `id` to that current value.
- `theme_color` and `background_color` — the first themes the OS chrome, the second paints the splash screen before the page loads.
- A separate icon with `"purpose": "maskable"`, so Android can apply its adaptive icon mask without cropping content.

The fields alone are not enough: installability also requires the page be served over HTTPS (or `localhost` in development). Serve the manifest file itself with `Content-Type: application/manifest+json`.

**Offer installation in the page, in this order.** The manifest makes the app installable through browser UI you do not control. The Web Install API adds an in-page path, and the fallback chain is the implementation: the declarative `<install>` element (browser-rendered, needs no JavaScript) where supported; `navigator.install()` behind your own button where you need custom UI — both end in the browser's consent UI, never a silent install; and the legacy `beforeinstallprompt` event as the final Chromium path. `<install>` and `navigator.install()` need an `id` in the manifest, or a manifest ID passed explicitly. Neither is Baseline: both shipped in Chrome and Edge 158 in November 2026, and Firefox and Safari support neither. Feature-detect down the chain, and where none of it exists the browser's own install affordance is the fallback — never gate content or features on an install prompt appearing.

## Common mistakes

- Linking the manifest but serving it as `text/html` or with a missing file — installability silently fails.
- One square icon with the logo touching the edge, used as the maskable icon. Android crops it into a circle and chops the brand.
- `start_url` pointing to a 404 because someone changed the URL structure.
- Setting `display: fullscreen` and breaking the user's ability to leave the site.
- Forgetting `theme_color`, leaving the status bar bright white.

## Verification

- DevTools → **Application** → **Manifest**: every field parses, every icon loads.
- The "Install" affordance appears in the address bar in Chromium browsers.
- Test the maskable icon with [maskable.app](https://maskable.app).
- `curl -I https://example.com/site.webmanifest` returns `200` and `application/manifest+json`.
