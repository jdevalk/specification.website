---
title: "Client-side navigation"
slug: client-side-navigation
category: accessibility
summary: "When a script swaps the page content instead of loading a new document, it must also do what the browser would have done: change the URL and title, move focus, handle scrolling and keep the Back button working."
status: recommended
order: 45
appliesTo: [all]
relatedSlugs: [keyboard-navigation, title, status-messages, bfcache, server-side-rendering, soft-404]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  partly: ["2.4.2", "2.4.3"]
sources:
  - title: "Understanding Success Criterion 2.4.2: Page Titled"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html"
    publisher: "W3C"
  - title: "Understanding Success Criterion 2.4.3: Focus Order"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html"
    publisher: "W3C"
  - title: "HTML Standard — The NavigateEvent interface"
    url: "https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-navigateevent-intercept-dev"
    publisher: "WHATWG"
  - title: "MDN — NavigateEvent: intercept() method"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/intercept"
    publisher: "MDN"
---

## What it is

Client-side navigation is when a script handles a click on a link, fetches the new content and swaps it into the page that is already open. Single-page apps work this way, and so do many sites that add it to make page changes feel faster.

A normal page load does more than show new content. The browser changes the address and the title, starts reading and tabbing from the top, resets the scroll position and adds an entry to the history. When a script takes over, each of those becomes the site's job.

The wrong belief is that the router takes care of this. A router changes the content and the URL. Whether it also changes the title, moves focus and restores scroll depends on the router and its settings, so check the result.

**Applies only if your site swaps pages with script.** A site that loads a new document for every page gets all of this for free.

## Why it matters

Someone who can see the screen notices that the page changed. Someone using a screen reader may get no signal at all: the link they activated is gone, focus is lost, and nothing says that a new page is there.

- **Titles** name the browser tab, the history entry and the bookmark, and are how screen-reader users check where they are. WCAG 2.4.2 (Level A) requires a descriptive title, and its explanation says that single-page applications should change it with each view.
- **Focus** decides what the next press of Tab reaches. WCAG 2.4.3 (Level A) requires an order that preserves meaning.
- **URLs and history** make Back, reload, sharing and "open in new tab" work, for everyone.

## How to implement

First ask whether you need it. A full page load with good [caching](/spec/performance/cache-control/), [bfcache](/spec/performance/bfcache/) support and [view transitions](/spec/performance/view-transitions/) can feel just as fast and has none of these duties.

If you do swap content, on every navigation:

- **Keep real links.** Use `<a href>` with a URL that the server answers with the same content. The link then still works in a new tab, without script and for crawlers.
- **Change the URL** and add one history entry per view.
- **Update `document.title`** to describe the new view.
- **Move focus** to the main heading of the new view, with `tabindex="-1"` on the heading. A screen reader then reads the heading, and Tab continues from there.
- **Handle scrolling.** Start a new view at the top, or at the fragment in the URL. On Back, return to the earlier position.
- **Say so when loading is slow or fails**, through a [status message](/spec/accessibility/status-messages/). On failure, show an error or fall back to a normal page load.
- **Update the other page-level values** that differ between views, such as `lang` on `<html>`.

The **Navigation API** does part of this. One `navigate` event covers link clicks, form submissions, script calls and Back or Forward, and `intercept()` turns the navigation into a same-document one. It has been Baseline newly available since January 2026, when Firefox 147 joined Chrome, Edge and Safari 26.2. By default the browser then handles scrolling, and resets focus to the first element with `autofocus`, or else to `<body>`. That is close to a normal load. To put focus on the heading instead, turn the default off:

```js
window.navigation?.addEventListener("navigate", (event) => {
  const url = new URL(event.destination.url);
  if (!event.canIntercept || event.hashChange || event.formData) return;
  if (event.downloadRequest !== null || !url.pathname.startsWith("/articles/")) return;

  event.intercept({
    focusReset: "manual",
    async handler() {
      const response = await fetch(url, { signal: event.signal });
      const html = await response.text();
      const next = new DOMParser().parseFromString(html, "text/html");

      document.title = next.title;
      document.querySelector("main").replaceWith(next.querySelector("main"));

      const heading = document.querySelector("main h1");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    },
  });
});
```

`preventScroll` leaves the scroll position to the browser, so Back still returns to the right place. In a browser without the API, the links simply load the page.

The API does not change the title. A view transition does not either: it animates the change and leaves the title and focus to you.

This site does not ship client-side navigation. Every link loads a new document, so the browser does this work.

## Common mistakes

- Leaving the title of the first page in place for the whole visit.
- Leaving focus on a link that was removed. The browser then falls back to the document, and the next Tab may land anywhere the user does not expect.
- Making the heading focusable with `tabindex="0"`, which adds a stop for every keyboard user. `-1` allows focus from script only.
- Using `<div onclick>` or `<a href="#">` for links to other views.
- Adding a history entry for every small state change, so that Back needs ten presses to leave the page.
- Showing "not found" content for a URL that the server answers with `200`. See [soft 404](/spec/seo/soft-404/).

## Verification

- Follow a link with the keyboard. Run `document.title` and `document.activeElement` in the console: both should belong to the new view.
- Do the same with a screen reader. You should hear that the page changed without searching for it.
- Scroll down, follow a link, press Back. You should return to the same place, with the old title.
- Reload each view and open it in a private window. The same content should appear.
- Open a link in a new tab with Ctrl or Cmd and click.
