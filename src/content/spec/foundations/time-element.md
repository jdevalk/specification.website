---
title: "Machine-readable dates (<time>)"
slug: time-element
category: foundations
summary: "Wrap dates and times that matter in <time datetime> so software reads the same moment people do, and say whether the value is a moment in time or a calendar date."
status: recommended
order: 165
appliesTo: [all]
relatedSlugs: [locale-content, structured-data, machine-readable-formats, feed-hygiene]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — The time element"
    url: "https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-time-element"
    publisher: "WHATWG"
  - title: "Working with Time and Timezones"
    url: "https://www.w3.org/TR/timezone/"
    publisher: "W3C"
  - title: "MDN — <time> HTML time (date) element"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/time"
    publisher: "MDN"
---

## What it is

`<time>` marks up a date, a time or a duration. The text inside is for people and can say anything. The `datetime` attribute is for software and has a strict format:

```html
<p>
  The concert starts on
  <time datetime="2027-03-18T19:30+01:00">18 March at 19:30</time>
  in Utrecht and lasts <time datetime="PT2H30M">two and a half hours</time>.
</p>
```

The wrong belief is that `<time>` formats the date, or converts it to the visitor's time zone. It does neither. The browser shows the text you wrote. Formatting is the job of the server or of `Intl`; see [locale-aware content](/spec/i18n/locale-content/).

There is a second trap in the value itself. `2026-12-25` and `2026-12-25T00:00Z` look like the same thing, and are not:

- A **calendar date**, such as a birthday, a public holiday or an invoice date, is the same date everywhere. W3C calls this a floating time. Write it without a time or offset: `2026-12-25`.
- A **moment**, such as a live stream or a deadline, happens once for the whole world and has a different clock time in each place. Write it with the offset: `2027-03-18T19:30+01:00`.

## Why it matters

"03/04", "Friday" and "2 hours ago" mean something only if you know who wrote them and when. A calendar tool, a translation service, a script or an AI agent that reads the page has to guess. `datetime` removes the guess at almost no cost.

The element has been Baseline widely available since 2020. In browsers it has no visible effect. Do not add it for search rankings: it states a fact about the page, and [structured data](/spec/seo/structured-data/) should state the same one.

## How to implement

- **Mark up dates that someone may act on**: publication dates, events, deadlines, opening times. A year in running text does not need it.
- **Use the format that matches what you know:**

| You mean              | `datetime`               |
| --------------------- | ------------------------ |
| A date                | `2026-12-25`             |
| A month or a year     | `2026-12` or `2026`      |
| A moment              | `2026-12-25T09:00+01:00` |
| A daily time          | `09:00`                  |
| A yearly date         | `12-25`                  |
| A duration            | `PT1H30M`                |

- **Do not invent precision.** If you only know the day, do not add midnight.
- **Name the place or time zone in the text** for events. An offset such as `+01:00` tells software the exact moment, but it is not a time zone: it does not say when summer time starts. For something that repeats every week at 09:00 in Amsterdam, state the city.
- **Give relative times an exact value.** `<time datetime="2026-12-25T09:00+01:00">3 hours ago</time>` stays correct when the page comes from a cache. Show the exact date as text too, once it is more than a few days old.
- **Generate the text and the attribute from one stored value**, and use that value for `datePublished`, the sitemap and the feed as well.

If a script shows dates in the visitor's own format, read the value from `datetime` and be careful with plain dates. JavaScript reads `new Date("2026-12-25")` as midnight UTC, so a visitor in New York sees 24 December. Format plain dates with `timeZone: "UTC"`, or use `Temporal.PlainDate`, which has been Baseline newly available since 14 December 2026.

**This site ships it.** The "Updated" date on this page, and the dates on the [changelog](/changelog/), are `<time>` elements with a plain date.

## Common mistakes

- Putting a readable date in the attribute: `datetime="25 December 2026"` is not valid. The same goes for `datetime="25-12-2026"`.
- Leaving out `datetime` when the text is not in a valid format. Without the attribute, the text itself has to be machine-readable.
- Leaving the offset off a moment. `2026-12-25T09:00` is 09:00 wherever the reader happens to be.
- Text and attribute that name different days, usually because one was converted to UTC and the other was not.

## Verification

- Run an [HTML checker](https://whatwg.org/validator/). It reports invalid `datetime` values.
- Set your computer or DevTools to a time zone west of Greenwich, such as New York, and then to one far east, such as Auckland. Plain dates must not change.
- Compare the visible date, `datetime` and the structured data on one page.
