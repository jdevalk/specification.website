---
title: "Accessible names"
slug: accessible-names
category: accessibility
summary: "Every control needs a name in the accessibility tree, and that name must contain the words shown on screen. aria-label replaces the visible text; it does not add to it."
status: required
order: 85
appliesTo: [all]
relatedSlugs:
  [aria-usage, empty-links-buttons, form-labels, link-text, native-interactive-elements]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["2.5.3"]
  partly: ["4.1.2"]
sources:
  - title: "WCAG 2.5.3 — Label in Name (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html"
    publisher: "W3C"
  - title: "WCAG 4.1.2 — Name, Role, Value (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html"
    publisher: "W3C"
  - title: "Accessible Name and Description Computation 1.2"
    url: "https://www.w3.org/TR/accname-1.2/"
    publisher: "W3C"
  - title: "Providing Accessible Names and Descriptions"
    url: "https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/"
    publisher: "W3C WAI"
---

## What it is

The accessible name is the short text by which software knows a control. A screen reader speaks it, a voice-control user says it, and other programs that operate the page through the accessibility tree find the control by it. The browser works it out from your HTML.

WCAG sets two rules, both Level A:

- **Every control has a programmatically determinable name.** This is the naming part of 4.1.2, which also covers roles, states and values.
- **The name contains the visible label** (2.5.3, Label in Name). This includes words in an image used as a label. Keep the words together in the same order. Putting them first helps voice users, but the criterion also permits extra words before the label.

The common mistake is to think that `aria-label` gives screen readers something *extra*. On a link or button it **replaces** the content. `<button aria-label="Find in this site">Go</button>` is not "Go, find in this site"; its name is "Find in this site", and "Go" is gone.

## Why it matters

Someone using voice control sees “Go” and says “click Go”. If the software looks for a control named “Go”, it may find nothing. The person cannot see the name the software expects.

Screen-reader users who can see part of the page hear one thing and read another. And a name that is only in the markup is easy to forget: the visible text gets edited or translated, the hidden text does not.

## How to implement

**Use the visible text as the name.** This needs no ARIA at all, and the two can never drift apart:

```html
<button type="submit">Search</button>

<label for="email">Email address</label>
<input id="email" type="email">
```

For common HTML controls, check these sources in order. The applicable sources depend on the element and its role. An empty attribute or an unresolved reference may fall through to another source.

1. `aria-labelledby`, the text of the elements it points to.
2. `aria-label`.
3. The element's own HTML label: `<label>` for a field, `alt` for an image, `<legend>` for a `<fieldset>`.
4. The content, for links, buttons and other elements named by what is in them.
5. `title`, as a last resort. For text fields, `placeholder` comes after that. Do not rely on either.

**Icon-only controls** have no visible text to match, so give them a name that says what they do: `aria-label="Close"`. Hide the icon itself with `aria-hidden="true"`.

**To add context, keep the visible words and extend them.** Any of these gives a name that starts with "Edit":

```html
<button>Edit <span class="visually-hidden">delivery address</span></button>

<button aria-label="Edit delivery address">Edit</button>

<h3 id="addr">Delivery address</h3>
<button id="edit-addr" aria-labelledby="edit-addr addr">Edit</button>
```

In the last one the button refers to itself first, then to the heading. Prefer it over `aria-label` when the text is already on the page, since it changes and translates along with the page.

**To add a hint rather than a name, use `aria-describedby`.** Screen readers announce it after the name, and voice commands are unaffected.

Case and most punctuation do not count: "First Name:" on screen and "first name" as the name is a pass. Symbols used as icons, such as `×` for close or `B` for bold, are not a visible label, so name the function instead.

On this site the desktop search button takes its name from the word “Search”. The shortcut hint is separate from the label. The mobile button shows just an icon and has an explicit name.

## Common mistakes

- `aria-label` on a button or link that already has clear text, worded differently.
- Extra words in the middle: "Download" + hidden "gizmo" + "specification". The visible phrase no longer appears in one piece.
- `aria-labelledby` that points only at a heading, dropping the link's own "Read more". See [link text](/spec/accessibility/link-text/).
- `aria-label` left in English on a translated page.
- `aria-label` on a plain `<div>`, `<span>` or `<p>`. These roles may not be named, so support is unreliable.

## Verification

- Inspect each control in the browser's accessibility panel. Compare the computed name with the visible label, including text in images. Check that the entire phrase appears together. Repeat in each supported language.
- Run an automated checker. In axe the rule is `label-content-name-mismatch`.
- Turn on Voice Control (macOS, iOS), Voice Access (Windows, Android) or similar, and operate the page by saying the labels you see.
