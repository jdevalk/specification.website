---
title: "The lang attribute on <html>"
slug: html-lang
category: foundations
summary: "Set a valid BCP 47 language tag on the <html> element so screen readers, translators, and browsers know what language the page is in."
status: required
order: 20
appliesTo: [all]
relatedSlugs: [doctype, meta-charset, title]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["3.1.1"]
  partly: ["3.1.2"]
sources:
  - title: "HTML Living Standard — The lang and xml:lang attributes"
    url: "https://html.spec.whatwg.org/multipage/dom.html#the-lang-and-xml:lang-attributes"
    publisher: "WHATWG"
  - title: "MDN — HTML lang global attribute"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/lang"
    publisher: "MDN"
  - title: "BCP 47 — Tags for Identifying Languages"
    url: "https://www.rfc-editor.org/info/bcp47"
    publisher: "IETF"
  - title: "WCAG 3.1.1 — Language of Page (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html"
    publisher: "W3C"
  - title: "HTTP headers, meta elements and language information"
    url: "https://www.w3.org/International/questions/qa-http-and-lang"
    publisher: "W3C Internationalization"
---

## What it is

Every HTML document should declare its primary language on the root element using the `lang` attribute:

```html
<html lang="en">
```

The value is a **BCP 47 language tag** — a short, standardised string that identifies a language and, optionally, a region or script. Examples: `en`, `en-GB`, `nl`, `pt-BR`, `zh-Hant`, `de-AT`.

## Why it matters

The language of the page is metadata that many systems rely on:

- **Screen readers** switch pronunciation engines based on `lang`. Without it, VoiceOver and NVDA read English text with a Dutch accent, or vice versa, making content unintelligible.
- **Browsers** offer translation prompts ("Translate this page from French?") only when they know the source language.
- **Spell checkers** in `<textarea>` and `contenteditable` fields use the document language as their default.
- **CSS** can match `:lang(en-GB)` to apply locale-specific typography (quotation marks, hyphenation).
- **WCAG 3.1.1 Level A** requires the human language of every page to be programmatically determinable.

A missing `lang` is one of the most common accessibility failures, and one of the easiest to fix.

Do not count on it for search. Google [works out the language from the visible text](https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites) and says that it does not use `lang`. To connect language versions of a page, use [hreflang](/spec/i18n/hreflang/).

## How to implement

Use a valid BCP 47 tag. The simplest form is just the two-letter ISO 639-1 language code:

```html
<html lang="en">
<html lang="fr">
<html lang="ja">
```

Add a region only when it changes meaning — currency, spelling, or pronunciation:

```html
<html lang="en-GB">   <!-- British English: "colour", "behaviour" -->
<html lang="en-US">   <!-- American English: "color", "behavior" -->
<html lang="pt-BR">   <!-- Brazilian Portuguese -->
<html lang="zh-Hant"> <!-- Traditional Chinese script -->
```

For sections of a page in a different language, use `lang` on a child element:

```html
<p>The French call it <span lang="fr">pamplemousse</span>.</p>
```

For right-to-left scripts (Arabic, Hebrew), pair `lang` with `dir`:

```html
<html lang="ar" dir="rtl">
```

### `Content-Language` is not a substitute

There is also an HTTP response header with a similar name. They answer different questions:

|         | `lang` on `<html>`            | `Content-Language` header                        |
| ------- | ----------------------------- | ------------------------------------------------ |
| Says    | which language the text is in | which readers the page is meant for              |
| Values  | one language                  | one or more, such as `en, cy`                    |
| Used by | screen readers, browsers, CSS | tools that tell language versions of a page apart |

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-8.5) gives the example of a first lesson in Latin for English readers. Its header is `Content-Language: en`, however much Latin is on the page. The Latin passages each get their own `lang="la"`.

- **Always set `lang`.** It wins over the header. Browsers fall back to the header only when there is no `lang`, only if it names a single language, and not in the same way everywhere.
- **Send `Content-Language` when one URL can return different languages**, together with [`Vary: Accept-Language`](/spec/performance/vary/). Otherwise it is optional.
- **Do not use `<meta http-equiv="content-language">`.** The HTML Standard marks it as non-conforming and points to `lang` instead.

This site sets `lang` and does not send `Content-Language`: it has one language, and each URL has one version.

## Common mistakes

- Omitting the attribute entirely. Many CMS templates ship without it.
- Using made-up codes like `lang="english"` or `lang="us"`. Only BCP 47 tags are valid.
- Setting `lang="en"` on a Dutch site because the template was copied from an English boilerplate.
- Over-specifying the region (`lang="en-US"` on a generic global English site is fine but rarely needed).
- Forgetting to update `lang` on translated pages — every locale needs its own value.

## Verification

- View source: confirm `<html lang="...">` is present and matches the actual content language.
- Run `document.documentElement.lang` in DevTools.
- Use an accessibility checker (axe, Lighthouse). Both flag missing or invalid `lang`.
- Listen to the page with a screen reader and confirm pronunciation matches the language.
