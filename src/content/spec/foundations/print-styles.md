---
title: "Print styles"
slug: print-styles
category: foundations
summary: "Make pages print, and save to PDF, as readable content: no navigation, no clipped code or tables, no collapsed text left out, and dark text on a light page."
status: recommended
order: 125
appliesTo: [all]
relatedSlugs: [color-scheme, data-tables, native-interactive-elements, dialog-element]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — Printing"
    url: "https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#printing"
    publisher: "WHATWG"
  - title: "CSS Fragmentation Module Level 3"
    url: "https://www.w3.org/TR/css-break-3/"
    publisher: "W3C"
  - title: "CSS Color Adjustment Module Level 1"
    url: "https://www.w3.org/TR/css-color-adjust-1/"
    publisher: "W3C"
  - title: "MDN — Printing"
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Printing"
    publisher: "MDN"
---

## What it is

Print styles are the CSS rules that apply when a page is put on paper instead of a screen. They live in an `@media print` block, or in a stylesheet with `media="print"`.

The wrong belief is that nobody prints web pages. "Save as PDF" uses the same path: the HTML Standard runs the same printing steps for "a PDF copy" as for a printed one. Every invoice, ticket or article that someone saves as a PDF goes through your print styles, whether you wrote any or not.

## Why it matters

Paper cannot scroll, click or expand. Whatever the screen version hides behind those actions is simply missing:

- Text in a **scrolling box** is cut off at the edge of the box.
- Text in a **closed `<details>`** is left out.
- A link shows its words but not **where it goes**.

Menus and cookie notices do print. Anything with `position: fixed` is repeated on every page, on top of the text. People print the pages that matter most to them: receipts, tickets, recipes, directions, contracts and forms.

## How to implement

Start with what a reader on paper needs, and remove the rest:

```css
@media print {
  /* Paper is light, whatever theme the visitor uses. */
  :root {
    color-scheme: light;
  }

  /* Things you can only use on a screen. */
  nav, .site-header, .site-footer, .cookie-notice, button {
    display: none;
  }

  /* Paper cannot scroll. */
  .table-wrapper, pre {
    overflow: visible;
    height: auto;
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* Closed sections still hold content. */
  details::details-content {
    content-visibility: visible;
    height: auto;
  }

  /* Do not split these over two pages. */
  h2, h3 { break-after: avoid; }
  figure, tr { break-inside: avoid; }
}
```

- **Colours.** By default a browser may drop backgrounds and darken text to save ink. Do not let meaning depend on a background colour. If a chart or table really needs it, set `print-color-adjust: exact` on that element only. People can still override it.
- **Dark themes.** If visitors can choose a dark theme, reset it for print as above, or with your own variables. A dark page printed with backgrounds on is a sheet of ink.
- **Links.** Where the address is useful, such as in references, print it after the link: `a[href^="http"]::after { content: " (" attr(href) ")"; }`. Leave it out where it would clutter the text.
- **Tables.** Put the column headings in `<thead>`, so that they are repeated on each page. See [data tables](/spec/accessibility/data-tables/).
- **Margins and paper size.** Use `@page { margin: 2cm; }`. Leave the paper size alone unless the document needs a specific one, such as a label. A4 and US Letter users both have to print it.
- **A print button** is optional. It calls `window.print()`, which opens the same dialog as the browser menu.

**Support.** `break-inside: avoid` has worked in all major browsers since January 2019. Browser data lists `break-after: avoid` for Chrome and Edge only. `@page` has been Baseline newly available since December 2024, `print-color-adjust` since May 2025 and `::details-content` since September 2025. A browser that does not know a rule ignores it and prints the page without it.

**This site ships it.** Our print styles hide the header, footer and navigation, use the light theme, wrap long code lines and keep checklist items whole.

## Common mistakes

- Hiding every `<header>`, when the article's own title is inside one.
- Offering a separate "printer-friendly" page. It is a second URL to maintain and a duplicate for search engines.
- Making a PDF by hand next to the HTML page. The two drift apart.
- Loading images by script only when they scroll into view, so that the ones nobody scrolled to are blank on paper.
- Fixed heights and `100vh` sections, which cut content or leave blank pages.

## Verification

- Open the print preview on one page of each template, with the visitor theme set to dark as well as light. Read it to the end: nothing cut off, nothing missing.
- Do the same with "background graphics" switched off and on.
- In DevTools, emulate the `print` media type to inspect the rules.
- Save a long page as PDF and search it for a word from a collapsed section.
