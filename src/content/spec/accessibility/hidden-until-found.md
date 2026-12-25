---
title: "Hidden until found"
slug: hidden-until-found
category: accessibility
summary: "Use hidden=\"until-found\" for collapsible content so that find-in-page and fragment links can still reach the text and expand it automatically."
status: recommended
order: 150
appliesTo: [all]
relatedSlugs: [semantic-html, keyboard-navigation, aria-usage, heading-hierarchy]
updated: "2026-12-23T00:00:00.000Z"
sources:
  - title: "HTML Standard — The hidden attribute"
    url: "https://html.spec.whatwg.org/multipage/interaction.html#the-hidden-attribute"
    publisher: "WHATWG"
  - title: "CSS Containment Module Level 2 — Using content-visibility: hidden"
    url: "https://www.w3.org/TR/css-contain-2/#using-cv-hidden"
    publisher: "W3C"
  - title: "MDN — hidden global attribute"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/hidden"
    publisher: "MDN"
  - title: "Chrome for Developers — hidden=until-found and the beforematch event"
    url: "https://developer.chrome.com/docs/css-ui/hidden-until-found"
    publisher: "Google"
---

## What it is

`hidden="until-found"` is a value of the global `hidden` attribute defined in the HTML Standard. The content of an element marked this way is not rendered, but find-in-page (Ctrl/Cmd+F) and fragment navigation (a link to an `id` inside it) can still reach it. When either lands inside, the browser fires a `beforematch` event on the element, removes the `hidden` attribute, and scrolls to the target. Scripted scrolling does not count: `scrollIntoView()` leaves the panel closed.

**Findable is not the same as exposed to assistive technology.** While the panel is collapsed, its text is hidden from screen readers, exactly as with plain `hidden`. A screen-reader user reaches it by operating the button that controls the panel, or by using the browser's own find-in-page, so that button still has to work and announce its state.

The browser's own stylesheet applies `content-visibility: hidden` to elements in this state, instead of the `display: none` that plain `hidden` gets. **Applying `content-visibility: hidden` directly in author CSS does not get you the same behaviour.** Per the CSS Containment specification, contents in that state are skipped from rendering *and* are not available to find-in-page. The reachability is a property of the HTML attribute, not the CSS property.

## Why it matters

- `display: none` removes content from find-in-page entirely. Accordion or tab patterns that hide panels with `display: none` are invisible to a user who knows the exact phrase they want.
- Find-in-page is a primary accessibility tool. Keyboard users, screen-reader users, users with cognitive disabilities, and anyone skimming a long document rely on it to locate content directly.
- Search engines and AI crawlers vary in how they treat content hidden with `display: none`. `hidden="until-found"` keeps the text in the DOM and reachable, which is the honest signal: this is real content, just collapsed by default.

## How to implement

Mark each collapsed panel and listen for `beforematch` so your widget state stays in sync:

```html
<button aria-expanded="false" aria-controls="panel-1">Shipping</button>
<div id="panel-1" hidden="until-found">
  We ship worldwide within 48 hours…
</div>
```

```js
const panel = document.getElementById('panel-1');
panel.addEventListener('beforematch', () => {
  const button = document.querySelector('[aria-controls="panel-1"]');
  button.setAttribute('aria-expanded', 'true');
  // remove any matching collapsed class on the button or panel
});
```

**Prefer `<details>/<summary>` where you can.** For the everyday "click a heading to expand a panel" pattern, the native disclosure element gives you focus management, keyboard handling, and find-in-page reachability with zero JavaScript. Reach for `hidden="until-found"` when you need a custom widget that `<details>` cannot model — a search-driven FAQ, a complex tab strip, an off-screen mega-menu that must still be findable.

**Support.** This is not Baseline yet. Chrome and Edge have supported it since version 102 (May 2022) and Firefox fully since 148 (February 2026). Safari has revealed matches since 26.2 (December 2025), but find-in-page [does not scroll to them](https://webkit.org/b/304174). Browsers without support treat the value as plain `hidden`, so the panel stays closed until the user opens it and nothing breaks.

## Common mistakes

- Using `display: none` on accordion panels and then wondering why users cannot find the content they remember reading. Switch the closed state to `hidden="until-found"`.
- Substituting `content-visibility: hidden` in author CSS as a "CSS equivalent" of the attribute. It is not — author-applied `content-visibility: hidden` hides content from find-in-page in exactly the way the attribute is meant to avoid.
- Overriding `display` on the element. With `none`, `contents`, or `inline`, find-in-page cannot reveal it.
- Putting padding, borders, or margins on the hidden element itself. It still generates a box, so they show as an empty strip while the panel is closed. Style an inner wrapper instead.
- Using `hidden="until-found"` for content that should be permanently hidden — error messages, off-screen utility nodes, suppressed admin tools. Use plain `hidden` or `display: none` instead.
- Forgetting to update `aria-expanded` and the visual chevron state in the `beforematch` handler. The panel opens but the button still claims it is collapsed.

## Verification

- Open the page in Chrome, Edge, or Firefox. Press Ctrl/Cmd+F and search for a phrase that lives inside a collapsed panel. The browser should auto-scroll and reveal it.
- Repeat with a panel that uses `display: none`. The search should fail, confirming the regression you are avoiding.
- With a screen reader (VoiceOver, NVDA, JAWS), confirm the button announces its collapsed state, and that the panel is read once expanded.
- Follow a link to an `id` inside a collapsed panel. The panel should open.
- Inspect the element in DevTools after a match — the `hidden` attribute should be gone, the `beforematch` listener should have fired, and `aria-expanded` should read `true`.
