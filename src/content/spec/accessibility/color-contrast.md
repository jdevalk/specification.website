---
title: "Colour contrast"
slug: color-contrast
category: accessibility
summary: "Text and meaningful non-text elements must have enough contrast against their background so people with low vision and people in harsh light can read them."
status: required
order: 10
appliesTo: [all]
relatedSlugs: [focus-indicators, semantic-html, forced-colors, contrast-color]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.4.1", "1.4.3", "1.4.6", "1.4.11"]
sources:
  - title: "G183 — Distinguishing inline links from surrounding text"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/general/G183"
    publisher: "W3C"
  - title: "WCAG 1.4.3 — Contrast (Minimum) (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html"
    publisher: "W3C"
  - title: "WCAG 1.4.6 — Contrast (Enhanced) (Level AAA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html"
    publisher: "W3C"
  - title: "WCAG 1.4.11 — Non-text Contrast (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html"
    publisher: "W3C"
  - title: "WCAG 1.4.1 — Use of Color (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html"
    publisher: "W3C"
  - title: "Accessibility Checker — Low Contrast"
    url: "https://equalizedigital.com/accessibility-checker/insufficient-color-contrast/"
    publisher: "Equalize Digital"
---

## What it is

Contrast is the difference in luminance between the foreground (text, icons, control borders) and the background behind them. Luminance is not the same as how different two colours look. A vivid pairing chosen by hue, such as saturated red on green, can sit at almost the same lightness and fail, while an unremarkable dark grey on white passes comfortably. What the ratio measures is lightness against lightness, so picking colours because they clash or feel bold is no guarantee they contrast. WCAG defines minimum ratios that pages must meet so that text remains legible for users with low vision, age-related sight loss, or colour vision deficiencies, and for everyone reading on a glare-filled screen.

## Why it matters

Low contrast is consistently the single most common automated accessibility failure on the web. It locks out users with low vision, makes content unreadable in bright sunlight, and degrades comprehension even for users with average vision. Meeting the contrast minimum is the cheapest, highest-impact accessibility fix you can make to a site.

## How to implement

WCAG 2.2 sets three thresholds you should know:

- **1.4.3 Contrast (Minimum) — AA.** Body text needs at least **4.5:1**. Large text (18pt, or 14pt bold) needs **3:1**.
- **1.4.6 Contrast (Enhanced) — AAA.** Body text **7:1**, large text **4.5:1**.
- **1.4.11 Non-text Contrast — AA.** Meaningful UI components (input borders, focus rings, icon-only buttons) and graphics needed to understand the content need at least **3:1** against adjacent colours.

Pick colour pairs from a palette that has been checked against these ratios. Use design tokens, not one-off hex values, so a single fix propagates.

```css
:root {
  --text: #1a1a1a;       /* 17.4:1 on white — comfortable */
  --text-muted: #595959; /* 7.0:1 on white — passes AAA */
  --link: #0b5fff;       /* 5.1:1 on white */
}
```

APCA (the contrast algorithm being prototyped for WCAG 3) gives a more perceptually accurate score, especially for dark mode. Treat it as a useful second opinion, not a replacement — conformance today is still measured against WCAG 2 ratios.

## Use of colour

Contrast helps people read a label. WCAG 1.4.1 (Level A) asks whether they can understand the information without distinguishing hues. A red and a green status dot can each stand out well against white and still look the same to a colour-blind visitor.

So wherever a colour carries meaning, add a second visible cue:

- **Links inside a paragraph.** Keep the underline. If only the colour distinguishes links at rest, use at least 3:1 contrast against the surrounding text and add a cue such as an underline on hover and keyboard focus. Check text contrast against the background separately.
- **Status.** Put a word or a distinct icon next to the dot: "Paid", "Overdue".
- **Charts.** Label the lines directly, or vary dashes, markers and patterns.
- **Forms.** Mark required and invalid fields with text, not only a red border. See [form errors](/spec/accessibility/form-errors/).

A difference in lightness of at least 3:1 counts as an additional distinction when the task only requires telling the two colours apart. It does not help when they must know *which* colour it is, such as green for valid and red for invalid.

The cue has to be visible. Text that only screen readers get does not satisfy 1.4.1, because someone who cannot tell two colours apart may not use one.

In [instructions](/spec/accessibility/form-labels/#name-the-control-in-the-instructions), name the button. “Press **Continue**” works even if the green button moves to the left on a phone.

## Common mistakes

- Light grey body text on white ("#aaa on #fff" is 2.3:1 — a clear fail).
- Placeholder text used as the only label, set in a low-contrast grey.
- Brand-coloured buttons where the label sits below 4.5:1 on the button fill.
- Disabled states styled so low that sighted keyboard users cannot see which control has focus.
- Links in running text with no underline, told apart by colour alone.
- A chart legend that is only a row of coloured squares.
- Text laid over a busy image with no scrim or solid block behind it.

## Verification

- Run an automated checker (axe DevTools, WAVE, Lighthouse, Equalize Digital) on every template.
- Spot-check the reported failures by hand — automation can miss text on gradients or images.
- View the page in greyscale. Can you still find the links, read the chart and see which field is wrong?
- Test it in a high-glare environment.
