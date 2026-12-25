---
title: "Back button hijacking"
slug: back-button-hijacking
category: seo
summary: "Pressing Back must return the visitor to the page they came from. Never insert history entries or intercept Back to show ads, recommendations or another page, and check that third-party scripts do not do it for you."
status: avoid
order: 130
appliesTo: [all]
relatedSlugs: [third-party-scripts, bfcache, redirects, dialog-element]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Living Standard — History-action activation"
    url: "https://html.spec.whatwg.org/multipage/interaction.html#history-action-activation"
    publisher: "WHATWG"
  - title: "Spam Policies for Google Web Search"
    url: "https://developers.google.com/search/docs/essentials/spam-policies"
    publisher: "Google Search Central"
  - title: "Introducing a new spam policy for \"back button hijacking\""
    url: "https://developers.google.com/search/blog/2026/04/back-button-hijacking"
    publisher: "Google Search Central Blog"
  - title: "MDN — History: pushState() method"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/History/pushState"
    publisher: "MDN"
---

## What it is

Back button hijacking is when a page interferes with browser history, so that pressing Back does not take the visitor to the page they came from. They get an advert, a list of "recommended" articles, a page they never opened, or the same page again.

It is usually done by adding an entry to the history with `history.pushState()` and then reacting when the visitor goes back to it.

**`pushState()` itself is not the problem.** Applications that change views without loading a new page need it: opening a message in a mail client should add an entry, so that Back returns to the inbox. The test is whether the visitor would say they went somewhere. If they did, Back should undo it. If they did not, there should be nothing to undo.

The other common belief is that **code from an advertising network is not your responsibility**. Visitors cannot tell the difference, and Google acts on the page that shows the behaviour, whoever wrote the script.

## Why it matters

- **It traps people.** Back is how visitors leave a page that was not what they wanted. Someone who cannot leave is more likely to close the tab, and less likely to return.
- **It is a search spam violation.** Google lists it under malicious practices in its spam policies, and has enforced this since 15 June 2026. Pages that do it can receive a manual action or an automated demotion. The policy applies however the visitor arrived, not only from search.
- **Platforms work against it.** The HTML Standard requires a user interaction before a page may use certain history features, precisely because overuse "would make it harder for the user to traverse back using browser UI".

## How to implement

- **Add one history entry per real change of view, and only when the visitor asked for it.** Never on page load, on a timer or on scroll.
- **Use `history.replaceState()` for the rest.** Filters, the selected tab and the scroll position in a long list can update the URL without adding a step.
- **Make Back undo the last step.** When a visitor goes back within your application, show the previous view as it was, not a new one.
- **Don't use Back as an exit trigger.** No "before you go" overlay, no offer, no feed of other articles.
- **Redirect on the server.** A script that sets `location.href` after the page has loaded leaves the redirecting page in the history, so Back returns to it and it sends the visitor forward again. Use an HTTP [redirect](/spec/seo/redirects/), or `location.replace()` if it has to be a script.
- **Audit [third-party scripts](/spec/privacy/third-party-scripts/)**, starting with advertising, content recommendation and "exit intent" tools. Remove those that touch the history, or switch the feature off. If your site was given a manual action, request a review once it is fixed.

This site complies by doing nothing: its own scripts never add a history entry.

## Common mistakes

- Pushing an entry when a cookie banner, newsletter prompt or image gallery opens by itself.
- Testing only the site's own code, without the adverts that visitors see.
- Testing without touching the page. Some scripts wait for the first tap or click.
- Adding an entry for every filter change, so that leaving a list takes a dozen presses.

## Verification

- Start on another site, follow a link to your page, scroll, tap an empty area, and press Back **once**. You should be back on the other site. Repeat this on a phone, with adverts loaded and consent given, on each main template.
- Read `history.length` in the browser console when the page has loaded, and again after a minute of scrolling and tapping. It should not have grown.
- Search your scripts for `pushState`, `popstate` and `location.href`, and be able to explain each use.
- In Search Console, check the Manual actions report.
