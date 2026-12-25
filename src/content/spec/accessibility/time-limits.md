---
title: "Time limits and session timeouts"
slug: time-limits
category: accessibility
summary: "If your site sets a time limit, let people turn it off, lengthen it or extend it with one simple action after a warning. When a session does end, keep what they had typed."
status: required
order: 119
appliesTo: [all]
relatedSlugs: [accessible-authentication, redundant-entry, status-messages, cookie-attributes]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["2.2.1"]
  partly: ["2.2.5", "2.2.6"]
sources:
  - title: "WCAG 2.2.1 — Timing Adjustable (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html"
    publisher: "W3C"
  - title: "WCAG 2.2.6 — Timeouts (Level AAA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/timeouts.html"
    publisher: "W3C"
  - title: "WCAG 2.2.5 — Re-authenticating (Level AAA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/re-authenticating.html"
    publisher: "W3C"
  - title: "F40: Failure due to using meta redirect with a time limit"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/failures/F40"
    publisher: "W3C"
---

## What it is

A time limit is anything that happens after a set time without the user asking for it. A session that expires is the obvious case. A page that refreshes or redirects itself after a few seconds, and a message that disappears before you have read it, are time limits too.

WCAG 2.2.1 Timing Adjustable (Level A) accepts any one of these:

- **Turn off.** The user can switch the limit off before meeting it.
- **Adjust.** The user can choose from a wide range beforehand, extending to at least ten times the default.
- **Extend.** The user is warned before time runs out, has at least 20 seconds to extend it with a simple action, and can do so at least ten times.

Limits longer than 20 hours are exempt. A live auction qualifies only when the time limit is part of the event and no alternative is possible. An essential limit is one whose extension would invalidate the activity.

**Applies only if your site sets a limit.** Many sites do not need one.

### "Security needs it" is not an exemption

The common belief is that a security timeout falls outside accessibility rules. It does not. W3C says that a limit added for security reasons is still set by the content, and that session limits configured on the web server count as well. Certain limits, such as the short life of a two-factor code, can be essential. An idle timeout on a form is not: you can keep it, provided you warn and let people extend it.

## Why it matters

Filling in a form takes longer with a switch, a screen reader, a magnifier or a tired memory, and longer still if you have to leave the desk to find a document. When the session ends silently, the person finds out on pressing Submit. The usual result is a login page and an empty form, and the people who needed the most time have to start again.

## How to implement

- **Ask whether you need the limit at all.** The best session timeout for a contact form is none.
- **Say so at the start.** "You will be signed out after 30 minutes without activity" lets people prepare. The stricter WCAG 2.2.6 (AAA) asks for this whenever inactivity could lose data that you do not keep for more than 20 hours.
- **Warn in time, and visibly.** Show a dialog with one button, such as "Stay signed in". It must receive focus or be announced, or a screen-reader user will miss it. See [status messages](/spec/accessibility/status-messages/).
- **Give at least 20 seconds.** Two minutes is kinder. Remember that the user may be in another tab.
- **Keep the work.** Save entries as a draft, on the server if they are sensitive. After signing in again, return the user to the same step with everything still there. WCAG 2.2.5 (AAA) requires this; treat it as normal practice.
- **Count activity properly.** Someone typing a long answer sends no requests. If only page loads reset the timer, the most diligent user is the one signed out.
- **Do not redirect or refresh on a timer.** Use a server-side [redirect](/spec/seo/redirects/), which has no delay, and offer a button for loading new content.
- **Leave messages on screen until they are dismissed**, unless the same information can be found elsewhere. A notice that new mail has arrived may vanish, because the inbox shows it. An error message may not.
- **Put the slow work before the clock starts.** If seats are held for ten minutes, collect the name and address first.

This site does not need any of this: it has no accounts and sets no time limits.

## Common mistakes

- A warning that only reports what has happened: "Your session has expired."
- An extension that can be used once.
- A countdown that a screen reader announces every second.
- `<meta http-equiv="refresh" content="5; url=…">` on a "page has moved" notice.
- A client-side timer that disagrees with the server, so that "Stay signed in" does not extend the real session.

## Verification

- List every limit: sessions, holds and reservations, automatic refreshes, disappearing messages. Ask whoever runs the server, too.
- For each non-exempt limit, verify the option offered. Switch it off before starting, set it to ten times the default, or test the warning with a keyboard. For the warning option, measure the response window and extend ten times in a test environment.
- Let the session expire on purpose. Sign in again and see what is left of your work.
