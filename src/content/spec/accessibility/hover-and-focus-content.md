---
title: "Content on hover or focus"
slug: hover-and-focus-content
category: accessibility
summary: "Tooltips, hover cards and hover menus must be dismissible without moving away, stay open while the pointer is over them, and remain until the user is done. Anything that opens on hover must open on keyboard focus too."
status: recommended
order: 57
appliesTo: [all]
relatedSlugs: [popover-api, anchor-positioning, keyboard-navigation, focus-not-obscured]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.4.13"]
sources:
  - title: "WCAG 1.4.13 — Content on Hover or Focus (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html"
    publisher: "W3C"
  - title: "SCR39: Making content on focus or hover hoverable, dismissible, and persistent"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/client-side-script/SCR39"
    publisher: "W3C"
  - title: "ARIA Authoring Practices Guide — Tooltip Pattern"
    url: "https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/"
    publisher: "W3C WAI"
  - title: "HTML Standard — The title attribute"
    url: "https://html.spec.whatwg.org/multipage/dom.html#the-title-attribute"
    publisher: "WHATWG"
---

## What it is

Some content appears when the pointer rests on a control or the keyboard reaches it, and goes away afterwards: tooltips, link previews, hover menus. WCAG 1.4.13 (Level AA) sets three conditions for it:

- **Dismissible.** The user can close it without moving the pointer or the focus, normally with Escape. This is not needed if it reports an input error, or covers nothing that matters.
- **Hoverable.** If it opened on hover, the pointer can move onto it without it closing.
- **Persistent.** It stays until the user moves away, dismisses it, or its information is no longer valid. It does not close on a timer.

Tooltips drawn by the browser itself, from the `title` attribute, are exempt. That does not make them good: the HTML Standard discourages relying on `title`, because browsers often need a mouse to show it, which shuts out keyboard and touch users.

### A popover is not yet a tooltip

The [Popover API](/spec/foundations/popover-api/) and [anchor positioning](/spec/foundations/anchor-positioning/) make a tooltip easy to build, and it is tempting to assume that they make it accessible. They put the element on top and in the right place. When it opens, how long it stays and whether the pointer can reach it are still up to your script.

## Why it matters

Someone using a screen magnifier may see a small slice of the page at a time. The tooltip opens partly out of view, they move the pointer to read the rest, and it disappears. Or it covers the text they were reading, and the only way to close it is to move the very pointer that controls what they see. A large pointer, a tremor or slow reading leads to the same dead end.

## How to implement

First ask whether it should be hidden at all. Text people need in order to complete the task belongs on the page. On a touchscreen there is no hover, so many of your visitors will never see it.

If a tooltip still makes sense:

- **Open it on focus as well as hover.** The trigger must be focusable, so use a real `<button>` or link.
- **Close it on Escape**, and leave the focus where it is.
- **Keep it open while the pointer is over the trigger or the tooltip.** Place the two next to each other. If there is a gap, wait a few hundred milliseconds before closing, so that the pointer can cross.
- **Describe the trigger.** Give the tooltip `role="tooltip"` and point `aria-describedby` on the trigger at it:

```html
<button type="button" aria-describedby="vat-tip">VAT number</button>
<div id="vat-tip" role="tooltip" popover="hint">
  Starts with a two-letter country code.
</div>
```

- **Use `popover="hint"` for the layer.** Escape then closes it, and opening it does not close a menu underneath. It has been Baseline newly available since 14 December 2026, so check that Escape also works in slightly older browsers, or handle the key yourself.
- **Keep links and buttons out of tooltips.** A tooltip never receives focus, so nobody can reach them with the keyboard. If it needs controls, open it with a click.
- **Prefer click for menus.** A submenu that opens on activation avoids most of these problems.

An attribute for opening such content without script, `interestfor`, works only in Chromium-based browsers as of December 2026.

This site shows no content on hover: links and cards only change colour, and nothing on the page is revealed.

## Common mistakes

- Closing the tooltip as soon as the pointer leaves the trigger.
- A menu that opens on hover and cannot be opened with the keyboard.
- Closing after a few seconds.
- Chart labels that are replaced by the next point's label while the pointer travels towards them.
- Password rules or error help that exist only in a tooltip.

## Verification

- Hover over the trigger, then move the pointer slowly onto the content. It should stay.
- Press Escape without moving. It should close, and the focus should not move.
- Tab to the trigger. The same content should appear.
- Zoom to 400% and try to read a whole tooltip.
- Try it on a phone, and check that nothing essential is missing.
