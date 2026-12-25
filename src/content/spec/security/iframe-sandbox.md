---
title: "Sandboxing embedded content"
slug: iframe-sandbox
category: security
summary: "Put a sandbox attribute on every iframe whose content you do not control. Give back only the abilities the embed needs, so that a compromised widget cannot redirect your page or open popups."
status: recommended
order: 62
appliesTo: [all]
relatedSlugs: [frame-ancestors, permissions-policy, third-party-scripts, storage-access-api, content-security-policy]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — The iframe element, sandbox"
    url: "https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-sandbox"
    publisher: "WHATWG"
  - title: "Content Security Policy Level 3 — sandbox"
    url: "https://www.w3.org/TR/CSP3/#directive-sandbox"
    publisher: "W3C"
  - title: "<iframe> HTML inline frame element"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe"
    publisher: "MDN"
---

## What it is

The `sandbox` attribute takes abilities away from the page inside an `<iframe>`. Empty, it takes away nearly everything: no scripts, no forms, no popups, no downloads, no moving your page to another address, and no access to the embed's own cookies or storage. Each keyword you add gives one ability back.

```html
<iframe
  src="https://widget.example.net/map"
  title="Map of our office"
  sandbox="allow-scripts allow-same-origin"
></iframe>
```

It covers the opposite direction from [`frame-ancestors`](/spec/security/frame-ancestors/). That header decides who may put **your** page in a frame. `sandbox` limits what **someone else's** page may do inside yours.

It is also separate from the `allow` attribute. `allow` grants powerful features such as the camera, through [Permissions Policy](/spec/security/permissions-policy/). `sandbox` controls basic behaviour. An embed can need both.

## Why it matters

An iframe from another origin cannot read your page, and many people think that is the end of it. It can still send the visitor's whole tab to another address after a click, open popups and start downloads. You did not write the embed, and it can change tomorrow: the supplier can be hacked or sold, or an advert can slip through. The visitor will blame your site.

Browser support is not a concern. The attribute works in every current browser and has been Baseline widely available since January 2018. A few of its newer keywords are missing in some browsers.

## How to implement

**Start with an empty `sandbox` and add only what breaks.** Common keywords:

- `allow-scripts` — run JavaScript. Almost every widget needs it.
- `allow-same-origin` — let the embed keep its own origin, and so its own cookies and storage. Without it, the content is treated as coming from nowhere.
- `allow-forms` — submit forms.
- `allow-popups` — open new windows and tabs. Add `allow-popups-to-escape-sandbox` as well, or the pages it opens inherit the same limits and may not work.
- `allow-top-navigation-by-user-activation` — move the whole tab, but only after the visitor clicks. Payment and sign-in embeds may need this. Avoid the unrestricted `allow-top-navigation`.

**Understand the pair `allow-scripts allow-same-origin`.** You will read that it makes the sandbox useless. That is true in one case: when the embedded page has **the same origin as yours**, it can remove the attribute and reload itself. For an embed from another origin, the pair is normal and still blocks popups, forms, downloads and navigation of your page.

**Serve untrusted content from a separate domain.** If visitors can upload HTML, a sandbox on your own page is not enough, because anyone can open the file directly, outside the frame. Host it on another domain, and send the same limits as a header so that they always apply:

```http
Content-Security-Policy: sandbox
```

**Decide which sites may be framed at all** with `frame-src` in your [Content Security Policy](/spec/security/content-security-policy/).

This site has no embeds, so it does not use the attribute. Its policy allows frames from its own origin only.

## Common mistakes

- Pasting a supplier's embed code without a `sandbox`, then never looking at it again.
- Adding every keyword to make an error go away.
- Using `allow-scripts allow-same-origin` on a page from your own origin.
- Changing the attribute from a script after the frame has loaded. It takes effect only on the next navigation inside the frame.
- Sandboxing a frame that shows a PDF. It can stop the browser's built-in viewer from working.
- Setting the header form in a `<meta>` tag. Browsers ignore the `sandbox` directive there.

## Verification

- List every `<iframe>` on the site, including those that scripts add later. Each one from another party has a `sandbox`, and you can say why each keyword is there.
- Use the embed as a visitor would: play, search, submit, pay. Then remove one keyword at a time and see whether it still works.
- Watch the browser console. Blocked actions are reported there, and the message often names the missing keyword.
