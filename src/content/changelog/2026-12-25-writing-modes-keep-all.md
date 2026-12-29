---
title: "Line breaking: keep-all is for Korean, not all CJK"
date: "2026-12-25"
type: changed
relatedSlugs: [writing-modes]
---

The [writing modes page](/spec/i18n/writing-modes/) told you to set `word-break: keep-all` on Chinese and Japanese text. That was wrong: it stops those scripts from wrapping between characters, so narrow columns overflow. The page now gives separate advice for Japanese, Korean and Chinese.
