---
title: "Writing modes and CJK line breaking"
slug: writing-modes
category: i18n
summary: "Vertical text (Japanese, Traditional Chinese, Mongolian) needs CSS writing-mode. Line wrapping also differs per script: strict rules suit Japanese, wrapping at spaces suits Korean, and Chinese mostly needs the default."
status: optional
order: 35
appliesTo: [all]
relatedSlugs: [rtl-support, lang-attribute, locale-content]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "CSS Writing Modes Level 3"
    url: "https://www.w3.org/TR/css-writing-modes-3/"
    publisher: "W3C"
  - title: "CSS Text Module Level 3 — Line Breaking and Word Boundaries"
    url: "https://www.w3.org/TR/css-text-3/#line-break-property"
    publisher: "W3C"
  - title: "W3C i18n — Approaches to line breaking"
    url: "https://www.w3.org/International/articles/typography/linebreak.en"
    publisher: "W3C"
  - title: "MDN — writing-mode"
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/writing-mode"
    publisher: "MDN"
---

## What it is

Two CSS controls govern how non-Latin scripts flow and wrap, and neither has anything to do with the bidi mirroring covered by [RTL and bidirectional text](/spec/i18n/rtl-support/).

`writing-mode` sets the axis along which lines stack. `horizontal-tb` is the default. `vertical-rl` produces the traditional top-down, right-to-left columns used in Japanese and Traditional Chinese publishing. `vertical-lr` is used for Mongolian and some Manchu typesetting. Combine it with `text-orientation: mixed | upright | sideways` to choose how Latin letters and digits sit inside a vertical CJK run. `mixed` is the default: CJK characters stay upright and Latin text turns 90° clockwise.

`line-break` and `word-break` control where a line may wrap. Chinese, Japanese, Korean, and Thai each have script-specific rules — Japanese publishers forbid breaks before small kana and between certain punctuation pairs, Thai has no inter-word spaces at all — and Korean may break either between any two syllables or only at spaces. The browser applies most of this by itself once it knows the language. `line-break` sets how strict the punctuation rules are, and `word-break` sets whether a line may break inside a "word".

## Why it matters

Vertical CJK layouts are not decorative — they are how books, newspapers, and signage are typeset for hundreds of millions of readers. Without `writing-mode`, the only fallback is a rotated image, which kills selection, search, and accessibility.

Wrapping rules matter just as much. A Japanese paragraph allowed to break anywhere will split punctuation from its host character, leaving a comma stranded at the start of a line.

The mistake to avoid is treating "CJK" as one case. Chinese and Japanese have no spaces between words, and it is normal for a line to end between any two characters. Korean does have spaces. A rule that helps Korean can stop Chinese and Japanese from wrapping at all. Get this right and the page reads naturally; get it wrong and native readers immediately mark the site as foreign-built.

## How to implement

Pair every styling rule with the correct `lang` on the containing element. Browsers use [`lang`](/spec/i18n/lang-attribute/) to pick the right line-break dictionary; CSS alone is not enough.

```css
:lang(ja) {
  line-break: strict;
}

:lang(ko) {
  word-break: keep-all;
}

.vertical {
  writing-mode: vertical-rl;
}

/* A short number, set upright in the space of one character */
.vertical .tcy {
  text-combine-upright: all;
}
```

- **Japanese:** `line-break: strict` applies the most stringent rules for which characters may start a line. Leave `word-break` at `normal`.
- **Korean:** `word-break: keep-all` wraps at spaces, as English does. The default, breaking between any two syllables, is also a normal Korean style.
- **Chinese:** leave `word-break` at `normal`.

**Do not set `word-break: keep-all` on Chinese or Japanese text.** It forbids breaks between characters, so a sentence can only wrap at punctuation or spaces, and long runs overflow the column. There is one good use: a short Japanese heading where you mark the allowed breaks yourself with `<wbr>`. `word-break: auto-phrase` aims to do that automatically for Japanese, but it is not Baseline: as of December 2026 only Chromium-based browsers ship it (since version 119), so treat it as an extra.

For Thai, lean on `line-break: auto` and the browser's ICU-based segmentation; do not force `break-all`.

Switch from physical to logical properties everywhere. `padding-inline-start` and `padding-inline-end` follow the writing mode; `padding-left` and `padding-right` do not. The same applies to `margin-inline-*`, `border-inline-*`, `inset-inline-*`, and `text-align: start | end`.

Remember that flexbox and grid axes follow `writing-mode` too. Under `vertical-rl`, `flex-direction: row` runs vertically. Lay out with logical axes (`row` and `column`) and let the writing mode rotate them.

Enable `hyphens: auto` only where it applies. It needs a correct `lang` to pick a hyphenation dictionary, and most CJK content does not hyphenate at all.

## Common mistakes

- `word-break: keep-all` on all CJK text, including Chinese and Japanese. Narrow columns overflow.
- Setting `word-break: break-all` globally because "it stops overflow". It makes no difference between Han characters, which can already break, but it cuts English words and numbers at any letter.
- Leaving two-digit numbers sideways in vertical text. Set them upright with `text-combine-upright: all` (Baseline widely available since September 2024).
- Forgetting that flexbox and grid axes follow `writing-mode`; a `row` becomes vertical under `vertical-rl`.
- Hard-coding `padding-left` and `padding-right` instead of `padding-inline-start` and `padding-inline-end` — fragile under both RTL and vertical writing modes.
- Omitting `lang` on CJK or Thai content, so the browser cannot pick the right line-break dictionary and falls back to generic wrapping.
