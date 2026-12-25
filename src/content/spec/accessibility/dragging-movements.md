---
title: "Dragging movements"
slug: dragging-movements
category: accessibility
summary: "Provide click or tap alternatives to dragging, pinching and directional gestures. Let people cancel a mistaken press and operate motion controls without moving the device."
status: recommended
order: 146
appliesTo: [all]
relatedSlugs:
  [touch-target-size, keyboard-navigation, native-interactive-elements, mobile-form-inputs]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["2.5.1", "2.5.2", "2.5.4", "2.5.7"]
sources:
  - title: "WCAG 2.5.7 — Dragging Movements (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html"
    publisher: "W3C"
  - title: "WCAG 2.2 Recommendation"
    url: "https://www.w3.org/TR/WCAG22/#dragging-movements"
    publisher: "W3C"
  - title: "WCAG 2.5.1 — Pointer Gestures (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html"
    publisher: "W3C"
  - title: "WCAG 2.5.2 — Pointer Cancellation (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html"
    publisher: "W3C"
  - title: "WCAG 2.5.4 — Motion Actuation (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/motion-actuation.html"
    publisher: "W3C"
  - title: "MDN — Pointer events"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events"
    publisher: "MDN"
---

## What it is

**Dragging Movements** is WCAG 2.2 Success Criterion 2.5.7, at **Level AA**. A dragging movement is any operation where the pointer presses down on one point, moves along a path while held, and releases somewhere else — dragging a slider thumb, reordering a list, panning a map.

The criterion says that all functionality using a dragging movement must also be achievable **with a single pointer that never drags**, unless dragging is essential or the behaviour belongs to the user agent rather than to you.

The two exceptions are essential dragging and unmodified browser behaviour, such as a native scrollbar. A gesture that depends on a particular path has a separate test under 2.5.1.

### It does not ban drag and drop

The wrong belief to correct is that 2.5.7 outlaws dragging. It does not. Dragging is a fine interaction and most people like it. The criterion is purely **additive**: keep the drag, and add a second path to the same outcome that a single tap or click can walk. A sortable list that offers both drag handles and "move up" / "move down" buttons passes. A list that offers only the buttons also passes — but nobody asked you to remove the handles.

### Pointer gestures

WCAG 2.5.1 (Level A) covers gestures that your site interprets. If a function takes several simultaneous points of contact or a particular path, offer the same result with one pointer following no prescribed path. A sequence of taps is fine. A keyboard shortcut alone leaves out someone using a single touch or a head pointer.

- **Multiple contacts.** If pinching a map changes its scale, put zoom buttons beside the map. Let people reach the same range of scales by tapping them.
- **A required path.** If a gallery recognises a leftward swipe, provide a Next button. A rightward swipe needs a Previous button. Both should work with touch and mouse.

Ask what the code measures. Moving a pin to a destination by any route is a drag. Recognising a traced shape depends on the route itself. Tap-to-place can replace a drag, while a button can replace a gesture command.

A path can be essential when the task itself is to practise tracing a letter. Tracing that same letter to open a menu is a design choice. Gestures supplied by the browser or assistive technology, such as browser zoom, are outside this criterion.

## Why it matters

A drag requires sustained contact. It asks the user to keep contact while moving accurately, then release at exactly the right place. That combination excludes people who can point but cannot drag:

- Users with tremor, spasticity, or limited dexterity, for whom holding a press steady through a movement is unreliable.
- Users of head-pointers, eye-tracking, or mouth-sticks, where "press and hold while moving" is slow and error-prone.
- Switch-access users, who have no continuous pointer path at all.
- Anyone on a trackpad in a moving vehicle, or operating a touchscreen one-handed.

When the drag is the only route, these visitors are not merely inconvenienced — the feature is unreachable. If reordering your saved items or setting a price filter exists only as a drag, that function does not exist for them.

## How to implement

Start from the platform. `<input type="range">` already ships a non-dragging alternative: click anywhere on the track to jump the thumb there, and use the arrow keys once focused. A custom slider built from `<div>`s and `pointermove` handlers usually ships neither, which is how a passing control becomes a failing one.

Where you own the interaction, pair every drag with a click target:

- **Sliders and range controls.** Allow a click on the track to move the thumb. Add stepper buttons for fine adjustment where the range is wide.
- **Sortable lists.** Give each row "move up" and "move down" buttons, or a "move to…" control that opens a position picker. Keep the drag handle as well.
- **Maps and pannable canvases.** Provide directional arrow buttons and zoom `+` / `−` controls alongside drag-to-pan.
- **Carousels.** Provide previous / next buttons; do not rely on swipe alone.
- **Drop targets.** Offer a click-to-select, then click-to-place flow, or a plain file input beside the drag-and-drop zone.

Make the alternative a real, focusable control — a `<button>` — rather than a click handler bolted onto a `<div>`. That also satisfies [keyboard navigation](/spec/accessibility/keyboard-navigation/), which 2.5.7 does not itself require but which the same users usually need. Note that keyboard support alone does **not** satisfy this criterion: it is about the *pointer*, and a user with a head-pointer and no keyboard still needs a single-pointer route.

Size the alternative controls properly. A "move up" chevron that is 12 px square trades a dragging barrier for a [target-size](/spec/accessibility/touch-target-size/) one.

## Two related rules: letting go and moving the device

Two Level A criteria cover the same kind of problem, input that not everyone can control precisely.

### Act on release, not on press

People with tremor or low vision often touch the wrong spot first. If nothing happens until they lift the finger, they can slide off the control and no harm is done. WCAG 2.5.2 Pointer Cancellation asks for that way out.

In practice: **listen for `click`, not for `pointerdown`, `mousedown` or `touchstart`.** Native buttons and links already behave this way. Acting on the press to feel faster takes the escape away.

For a drag, the press may pick the item up, but the action finishes on release. Let people cancel it: dropping the item outside a valid target puts it back, or an undo button follows the drop. A preview that shows only while the pointer is held is fine, because release reverses it. Acting on the press is allowed only where it is essential, such as a piano key or an on-screen keyboard.

### Do not make shaking or tilting the only way

If shaking, tilting or gesturing at the camera does something, WCAG 2.5.4 Motion Actuation asks for two things:

- **An ordinary control for the same function**, such as an Undo button next to shake-to-undo.
- **A way to switch the motion response off**, so that a tremor or a bumpy ride does not trigger it.

A phone fixed to a wheelchair cannot be shaken at all. The exceptions cover motion that is essential, such as counting steps, and motion used through an accessibility-supported interface such as a user’s own assistive input device.

This site has no drag, press or motion handlers, so there is nothing to ship here.

## Common mistakes

- A custom slider that only responds to `pointerdown` + `pointermove`, ignoring a plain click on the track.
- Drag-only reordering with no per-row move controls.
- A drag-and-drop upload zone with no file input behind it.
- Assuming keyboard operability is enough — the criterion is specifically about single-pointer use.
- Providing controls for dragging but leaving a two-finger rotate gesture as the only way to turn an image.
- Closing a dialog or deleting an item on `pointerdown` or `touchstart`.
- Shake or tilt features with no button and no off switch.
- Adding "move up" / "move down" buttons that are hidden until hover, so touch users never see them.

## Verification

- List every gesture handled by the site. For each pinch, multi-finger action or directional swipe, put down the keyboard and repeat the task with single taps. Compare the result, including the available zoom range or all slides in the gallery.
- For every draggable control, complete the same task using only single clicks or taps — press and release in one spot, never moving while held. If you cannot, it fails.
- Test with the pointer only. Put the keyboard aside; keyboard access does not discharge this criterion.
- Press each control, slide off it, then let go. Nothing should happen.
- Search the code for `devicemotion` and `deviceorientation` listeners. Each needs a visible control and an off switch.
- Check each alternative control is at least 24×24 CSS px and visible without hover.
- Confirm that anything you treat as exempt is genuinely essential (a drawing surface) or genuinely user-agent-supplied (a native scrollbar), and not simply convenient.
