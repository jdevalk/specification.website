---
title: "Permissions-Policy"
slug: permissions-policy
category: security
summary: "Permissions-Policy lets you turn off powerful browser features — camera, microphone, geolocation, payment, USB — for your own pages and for any iframes you embed."
status: recommended
order: 80
appliesTo: [all]
relatedSlugs: [content-security-policy, frame-ancestors, referrer-policy, cross-origin-isolation, reporting-endpoints, storage-access-api]
updated: "2026-12-30T00:00:00.000Z"
sources:
  - title: "Permissions Policy (W3C Working Draft)"
    url: "https://www.w3.org/TR/permissions-policy/"
    publisher: "W3C"
  - title: "MDN — Permissions-Policy"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy"
    publisher: "MDN"
  - title: "Chrome for Developers — Control browser features with Permissions Policy"
    url: "https://developer.chrome.com/docs/privacy-security/permissions-policy"
    publisher: "Chrome for Developers"
---

## What it is

`Permissions-Policy` is the response header that succeeds the older `Feature-Policy`. It tells the browser which powerful features may be used by the current document and by any documents embedded in iframes. Features include camera, microphone, geolocation, payment, USB, fullscreen, autoplay, accelerometer, and many others.

```http
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
```

An empty allow-list `()` disables the feature entirely. `(self)` allows it on the current origin. `(self "https://embed.example.com")` allows it on the current origin and one named third party.

The header does not give an iframe anything by itself, and leaving it out does not leave embedded pages free to ask for your visitor's camera. Each feature has a default allowlist, and for the sensitive ones (camera, microphone, geolocation, payment, USB) that default is `self`: a cross-origin iframe is refused unless your markup grants the feature in the iframe's `allow` attribute. The header sets the outer limit; `allow` hands out permission inside it.

**Only Chromium-based browsers read the header.** Chrome and Edge have supported it since version 88 (January 2021). As of December 2026 Firefox and Safari ignore it, and support only the iframe `allow` attribute. So treat the header as an extra layer, and never as the only thing standing between a script and the camera.

## Why it matters

Your own origin can ask for most powerful features by default, and so can every third-party script you load, because a script runs with your origin's rights. If an injected or compromised script calls for the camera, the prompt carries your site's name. Turning off the features you do not use removes that option in browsers that read the header.

It also caps what embedded pages can be given. With `camera=()` set, an `allow="camera"` that someone later pastes in with a third-party widget has no effect. A few features, such as picture-in-picture and synchronous XHR, are open to every iframe by default, and for those the header is what closes them.

It is also a useful privacy signal: a site that explicitly disables geolocation is announcing it does not collect location data.

## How to implement

Send the header on every HTML response. Start by denying everything you do not use:

```http
Permissions-Policy: accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(self), geolocation=(), gyroscope=(), keyboard-map=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), sync-xhr=(), usb=(), web-share=(), xr-spatial-tracking=()
```

Then enable only the features you actually need, scoped as narrowly as possible:

```http
Permissions-Policy: camera=(self), microphone=(self), geolocation=(self), fullscreen=(self)
```

To allow a specific third party — say, a video embed — you need both halves. The header has to permit the origin:

```http
Permissions-Policy: fullscreen=(self "https://player.vimeo.com"), autoplay=(self "https://player.vimeo.com")
```

And the iframe has to be granted the feature with the `allow` attribute:

```html
<iframe src="https://player.vimeo.com/video/123" allow="fullscreen; autoplay" allowfullscreen></iframe>
```

Once your header names a feature, both halves are needed in Chromium: leave out either one and the embed is refused. With no header at all, `allow` alone would grant it, which is why the header matters as the ceiling. In Firefox the `allow` attribute alone decides, so keep it as narrow as the header. Safari reads only `camera`, `microphone`, `display-capture` and `screen-wake-lock` from `allow`, not `fullscreen` or `autoplay`, which is why the example also carries `allowfullscreen`.

## Common mistakes

- **Using the older `Feature-Policy` syntax.** Permissions-Policy uses structured headers with `()` lists, not space-separated origins.
- **Forgetting to allow features you actually use.** If `camera=()` is set, your own WebRTC code stops working.
- **Allowing `*` to "fix" a broken iframe.** Narrow it to the specific origin instead.
- **Setting the header on the API but not the HTML.** The policy applies to documents, so it has to be on the HTML response. A page you serve for others to embed can send its own header too, which can tighten what the embedding page allows but never widen it.
- **Adding the origin to the header and forgetting `allow`.** For a feature that defaults to `self`, the embed still gets nothing.
- **Copying a long list of feature names.** Names such as `battery`, `document-domain`, `navigation-override` and `execution-while-not-rendered` appear in many snippets, but browsers do not recognise them and ignore them.

## Verification

- `curl -sI https://example.com | grep -i permissions-policy` should print the header.
- Visit [permissionspolicy.com](https://permissionspolicy.com/) or use Chrome DevTools → Application → Frames → Permissions Policy to see the effective policy.
- Try `navigator.mediaDevices.getUserMedia({camera: true})` from the console on a page where camera is denied — in a Chromium-based browser it should reject with a permissions error.
- Audit embedded iframes; check that their `allow` attributes match what they actually need.
