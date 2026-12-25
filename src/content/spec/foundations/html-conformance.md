---
title: "Valid HTML"
slug: html-conformance
category: foundations
summary: "Run every page template through an HTML checker and fix the errors that change the document the browser builds, such as duplicate IDs, body elements inside <head> and wrong nesting."
status: recommended
order: 15
appliesTo: [all]
relatedSlugs: [doctype, canonical-url, semantic-html, form-labels, aria-usage]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — Syntax errors"
    url: "https://html.spec.whatwg.org/multipage/introduction.html#syntax-errors"
    publisher: "WHATWG"
  - title: "HTML Standard — The id attribute"
    url: "https://html.spec.whatwg.org/multipage/dom.html#the-id-attribute"
    publisher: "WHATWG"
  - title: "HTML Conformance Checkers"
    url: "https://whatwg.org/validator/"
    publisher: "WHATWG"
  - title: "Use valid HTML to specify page metadata"
    url: "https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata"
    publisher: "Google Search Central"
---

## What it is

Valid HTML follows the rules of the HTML Standard: elements are nested as allowed, required attributes are present and IDs are unique. A checker compares a page with those rules and lists the differences.

Two wrong beliefs pull in opposite directions:

- **"It looks fine, so it is fine."** Browsers never refuse a page. They repair what they get, following fixed rules, and say nothing. The repaired document can differ from the one you wrote.
- **"Every error is an accessibility failure."** WCAG used to have a rule on parsing, 4.1.1. [W3C removed it from WCAG 2.2 as obsolete](https://www.w3.org/WAI/standards-guidelines/wcag/faq/#parsing411). An error matters when it has an effect, and the lists below are the ones that usually do.

## Why it matters

Styles, scripts, assistive technology and crawlers all work with the repaired document. Some repairs have consequences that you cannot see on screen.

**A body element inside `<head>` ends the head.** Here, a tracking pixel sits above the canonical link:

```html
<head>
  <title>Red shoes</title>
  <img src="/pixel.gif" alt="">
  <link rel="canonical" href="https://example.com/red-shoes">
</head>
```

The browser closes `<head>` at the image. The canonical link ends up in `<body>`, where Google does not accept it. The page looks exactly the same.

**Two elements with the same `id`** compete, and the first one wins:

```html
<label for="email">Newsletter</label> <input id="email" name="news">
…
<label for="email">Your email</label> <input id="email" name="contact">
```

Clicking the second label focuses the newsletter field. The second input has no label at all. References such as `aria-describedby` and fragment links go to the first match as well.

## How to implement

Fix these first, because they change what the page does:

- **Duplicate `id` values.** They often come from a component that is used twice on one page.
- **`<img>`, `<div>`, `<iframe>` or text inside `<head>`**, often added by a tag manager or plugin.
- **Block elements inside `<p>`.** `<p><div>…</div></p>` becomes an empty or cut-off paragraph followed by a loose `<div>`.
- **Interactive elements inside each other**, such as a button inside a link, or a link inside a link. The browser splits nested links; a nested button leaves it unclear what a click does.
- **Unclosed elements**, above all links and formatting, which can swallow the rest of the page.
- **Content placed directly in `<table>`, `<ul>` or `<select>`** that is not allowed there. In a table it is moved to before the table.
- **ARIA attributes on elements that do not allow them**, such as `aria-label` on a plain `<div>`. See [ARIA usage](/spec/accessibility/aria-usage/).

Then make it stay that way:

- **Check templates, not single pages.** One page per template finds almost everything.
- **Check the output**, not the source files, because the errors appear when components are combined. For pages built in the browser, check the finished document too.
- **Run the checker in your build** and let new errors fail it. Start with a list of accepted known errors if there are many.

Treat the rest with judgement. A warning about an unneeded `type` attribute can wait. An unknown but deliberate value, such as a new `rel`, is not a mistake because a checker has not heard of it.

**This site:** we ran the Nu HTML Checker over every page when we wrote this one. It found an `aria-label` on a plain `<div>` on the home page and a skipped heading level on the category pages. Both are fixed. The check is not part of our build yet.

## Common mistakes

- Pasting code from "View source" of a rendered page into a checker and assuming that it is what your server sent. Check the URL, or the response itself.
- Adding a W3C "valid" badge. It says something about the day it was added.
- Fixing hundreds of harmless messages in one go, and breaking a template while doing it.
- Relying on an accessibility checker alone. It reports some of these errors, but not a canonical link that slipped into the body.

## Verification

- Check one page per template with the [Nu HTML Checker](https://validator.w3.org/nu/), by address or by pasting the HTML. It can also run locally, for pages that are not public.
- In the browser console, look for duplicate IDs:

```js
const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
console.log(ids.filter((id, i) => ids.indexOf(id) !== i));
```

- In the same place, `document.head.querySelector('link[rel="canonical"]')` must return the link and not `null`.
