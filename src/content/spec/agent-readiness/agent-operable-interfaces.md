---
title: "Interfaces agents can operate"
slug: agent-operable-interfaces
category: agent-readiness
summary: "Browser agents click and type through your real interface, using the accessibility tree and screenshots of the page. Native controls, accurate names and states, and a stable layout let them finish the task."
status: recommended
order: 65
appliesTo: [all]
relatedSlugs: [native-interactive-elements, form-labels, aria-usage, semantic-html, status-messages, core-web-vitals, webmcp]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Accessible Rich Internet Applications (WAI-ARIA) 1.2"
    url: "https://www.w3.org/TR/wai-aria-1.2/"
    publisher: "W3C"
  - title: "Build agent-friendly websites"
    url: "https://web.dev/articles/ai-agent-site-ux"
    publisher: "web.dev"
  - title: "Lighthouse agentic browsing scoring"
    url: "https://developer.chrome.com/docs/lighthouse/agentic-browsing/scoring"
    publisher: "Chrome for Developers"
  - title: "Allow Google-Agent traffic"
    url: "https://developers.google.com/crawling/docs/crawlers-fetchers/allow-google-agent"
    publisher: "Google Crawling Infrastructure"
---

## What it is

Some agents do not just read a page. They use it: they search, filter, fill in a form and press the button for someone who asked them to. This page is about the interface they have to work with. It needs no new protocol.

An agent can read the HTML itself, but for finding and using controls it mostly relies on two views of the page, often combined:

- **The accessibility tree.** This is the browser's list of what is on the page: the role, name and state of each element. Screen readers use the same tree.
- **Screenshots.** A vision model looks at the rendered page to find controls, grouping and emphasis.

The agent does best when both tell the same story. A `<div>` styled as a button exists only in the picture. A real button covered by a transparent layer exists only in the tree.

**This does not mean adding ARIA "for the AI".** Native HTML already fills the tree correctly. Wrong ARIA misleads an agent just as it misleads a screen reader, because it overrides what the browser would have said.

## Why it matters

A person who meets an unlabelled icon can guess, or hover over it to find out. An agent may press the wrong one, or give up and tell its user that your site did not work.

Agents that act on pages are real traffic today. Google documents `Google-Agent`, which navigates sites and performs actions at a user's request, and asks site owners to let it through search, filtering, add-to-cart and booking. Lighthouse has an experimental "Agentic Browsing" category that reuses accessibility checks and layout shift as signals.

The same work helps people first, so it pays off even if no agent ever visits.

## How to implement

- **Use native controls.** `<button>` for actions, `<a href>` for navigation, `<select>`, `<input>` and `<label>` for forms. See [native interactive elements](/spec/accessibility/native-interactive-elements/).
- **Give every control a name that says what it does.** Ten "Add" buttons on a results page are ten identical entries in the tree. Include the item: "Add Oslo lamp to basket". Keep the visible words in the name, so that the picture and the tree match.
- **Expose state as well as style.** A selected filter that only changes colour is invisible in the tree. Use a checked checkbox, `aria-pressed`, `aria-expanded` or `aria-current`, whichever fits.
- **Say what happened.** After an action, show the result in text, on the page, and in a [status message](/spec/accessibility/status-messages/). A toast that disappears after two seconds is easily missed between two screenshots.
- **Do not hide the only route behind hover or drag.** Offer a visible control that does the same.
- **Keep the layout still.** An agent picks a target and then clicks. If a banner loads in between, the click lands elsewhere. Reserve space for late content, as you would for [CLS](/spec/performance/core-web-vitals/).
- **Do not cover controls**, even with a transparent element. Google's guidance is that a vision model may discard what lies underneath, and controls of 8 square pixels or less.
- **Put a review step before anything costly.** Show the item, total and address before the final button, and label that button with the consequence: "Pay €49", not "Continue". The step lets the agent hand back to its user, and protects people from their own misclicks.
- **Keep steps addressable.** If search results and filters have URLs, an agent can go straight to them and return after an error.

If you want to go further, [WebMCP](/spec/agent-readiness/webmcp/) lets a page offer named functions, so that an agent need not click at all. It is optional and still changing. The interface comes first, because any browser agent can use it.

This site relies on the same basics: its search, menus and checklist are native buttons, inputs and links.

## Common mistakes

- **Equating a clean automated audit with a usable site.** Tools check that a button has a name, not that the name is right or that the checkout can be finished.
- **Building a separate "agent version" of the site.** It drifts from the real one, and an agent acting for a visitor starts where the visitor would.
- **Challenging every automated click.** A CAPTCHA in the middle of a form stops an agent that your user sent. [Verify](/spec/agent-readiness/web-bot-auth/) the agents you want where you can.

## Verification

- Pick one real task, such as "find a blue lamp under €50 and add it to the basket", and complete it with only the keyboard.
- Repeat it reading only the accessibility tree in your browser's developer tools. Every control needs a role, a distinguishing name and, where relevant, a state.
- Give the same task to a browser agent and watch where it hesitates. Use a test account, so that a mistake costs nothing.
- Run Lighthouse's Agentic Browsing category. It is experimental and reports passed checks instead of a score from 0 to 100, so read the individual failures.
