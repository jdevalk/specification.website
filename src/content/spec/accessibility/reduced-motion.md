---
title: "Reduced motion"
slug: reduced-motion
category: accessibility
summary: "Respect the reduced-motion preference for animations. Check flashing content separately, including video, adverts and loops, even when the visitor has no motion preference."
status: required
order: 125
appliesTo: [all]
relatedSlugs: [focus-indicators, semantic-html, color-contrast, forced-colors, autoplay-media]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["2.3.1", "2.3.3"]
  partly: ["2.2.2"]
sources:
  - title: "WCAG 2.3.1 — Three Flashes or Below Threshold (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html"
    publisher: "W3C"
  - title: "WCAG 2.2 — General flash and red flash thresholds"
    url: "https://www.w3.org/TR/WCAG22/#dfn-general-flash-and-red-flash-thresholds"
    publisher: "W3C"
  - title: "WCAG 2.3.3 — Animation from Interactions (Level AAA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html"
    publisher: "W3C"
  - title: "WCAG 2.2.2 — Pause, Stop, Hide (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html"
    publisher: "W3C"
  - title: "MDN — prefers-reduced-motion"
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion"
    publisher: "MDN"
  - title: "WP Accessibility — Image animation and accessibility"
    url: "https://wpaccessibility.org/docs/topics/code/images/image-animation/"
    publisher: "WP Accessibility"
  - title: "web.dev — prefers-reduced-motion: Sometimes less movement is more"
    url: "https://web.dev/articles/prefers-reduced-motion"
    publisher: "web.dev"
---

## What it is

Some users have signalled at the operating-system level that they want motion on screen reduced. The browser exposes that signal through the `prefers-reduced-motion` media query. When the value is `reduce`, the user is asking you to remove or shorten non-essential animation.

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

## Why it matters

Uncontrolled motion is not a taste issue. It causes real harm:

- **Vestibular disorders.** Parallax, zooming transitions, and long slide-ins can trigger nausea, dizziness, and disorientation that lasts for hours.
- **Migraine and photosensitivity.** Looping background video and flashing transitions are common triggers.
- **Seizure risk.** Flashing can trigger seizures. Check the output that visitors see even when they have never set a motion preference.

WCAG 2.2.2 (Level A) covers [motion and automatic updates alongside other content](/spec/accessibility/autoplay-media/). The five-second limit applies to automatic movement, blinking or scrolling. Automatic updates have no such grace period. WCAG 2.3.3 (Level AAA) goes further: motion triggered by interaction must be disableable unless essential to the function.

## How to implement

Cover both CSS animations and JavaScript-driven motion.

```js
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
if (!reduce.matches) {
  startCarousel();
}
reduce.addEventListener('change', (e) => {
  e.matches ? stopCarousel() : startCarousel();
});
```

For video, show a poster until the visitor chooses to play it. Keep the controls available:

```html
<video controls playsinline poster="/tour.jpg" src="/tour.mp4"></video>
```

Autoplaying background video should be gated on `prefers-reduced-motion: no-preference`, or shipped as a static poster image by default.

Distinguish decorative motion from meaningful motion. Replace a spinning progress icon with a static “Loading…” label. A tutorial transition that shows where a panel came from can be shortened to a fade rather than removed.

The worst offenders to audit first:

- Parallax scrolling.
- Large zoom or slide-in transitions on scroll.
- Autoplay carousels and sliders.
- Looping background video.
- Confetti, particle effects, and infinite marquees.

Browser support is universal across Chrome, Edge, Safari, and Firefox.

## Three flashes or below threshold

WCAG 2.3.1 (Level A) applies to the whole page, including adverts, animated images and embedded video. The simplest approach is to avoid flashing. Replace a blinking error border with a steady outline and a message.

A flash is a pair of opposing changes, such as a change from dark to light and back. A single cut is only one transition. Check every sliding one-second interval, including across a loop boundary. There are two ways to meet the criterion:

- **Limit the rate.** Keep flashes to three or fewer in any one-second interval. Averaging over the length of a clip can hide a short burst.
- **Verify the thresholds.** If the rate is higher, use a flash analysis tool that tests both the general flash and red flash thresholds. The tests account for changes in brightness, transitions involving saturated red and the combined area flashing at once. A small preview can pass while the full-screen version fails.

Analyse the final output at the largest available size, including full-screen playback. For loops, include several repeats. Check the highest dynamic range offered. Use automated analysis before asking anyone to view suspect footage. If the result is uncertain, remove the effect or slow the sequence and test again.

A pause control or a reduced-motion option cannot prevent exposure before someone reaches it. Test the default presentation too.

## Common mistakes

- Treating reduced motion as optional polish. It is a required accessibility behaviour.
- Removing transitions but leaving autoplay video running.
- Hiding the pause control behind a hover state on a touch device.
- Animating in JavaScript with no `matchMedia` check, so CSS overrides do nothing.

## Verification

- In macOS System Settings, enable **Accessibility → Display → Reduce motion**. Reload the page. Decorative animation should stop.
- In Chrome DevTools, open the command menu and run **Emulate CSS prefers-reduced-motion: reduce**.
- Check for a way to pause, stop or hide non-essential motion that starts automatically, lasts longer than five seconds and appears alongside other content.
- Check video, transitions and animations for flashes, including the join between the last and first frames. Record the rate or keep the analysis report showing that both threshold tests passed.
