---
title: "Error prevention for important submissions"
slug: review-before-submit
category: accessibility
summary: "Orders, contracts, deletions and test answers need a safety net: let people undo the action, correct their mistakes, or review everything before it becomes final."
status: recommended
order: 114
appliesTo: [all]
relatedSlugs: [form-errors, redundant-entry, status-messages, dialog-element]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["3.3.4"]
sources:
  - title: "WCAG 3.3.4 — Error Prevention (Legal, Financial, Data) (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html"
    publisher: "W3C"
  - title: "G98: Providing the ability for the user to review and correct answers before submitting"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/general/G98"
    publisher: "W3C"
  - title: "G99: Providing the ability to recover deleted information"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/general/G99"
    publisher: "W3C"
---

## What it is

Some submissions cannot be taken back: a non-refundable ticket, a signed contract, a deleted account, an exam paper. WCAG 3.3.4 (Level AA) requires at least one of these for them:

- **Reversible.** The user can undo the submission.
- **Checked.** The data is checked for input errors, and the user gets the chance to correct them.
- **Confirmed.** The user can review, correct and confirm the information before it becomes final.

It covers four situations: legal commitments, financial transactions, changing or deleting data that the user controls, and submitting answers to a test.

[Accessible form errors](/spec/accessibility/form-errors/) deal with input that is wrong in a way a computer can detect. This page is about input that is valid and still not what the person meant: the right format, the wrong date.

### It does not mean "Are you sure?" everywhere

W3C says explicitly that asking for confirmation at every save is not the intention. Dialogs that appear constantly are clicked away without being read, and then the one that mattered is clicked away too. Keep them for what cannot be undone.

## Why it matters

Everyone makes slips. People who transpose letters or digits, whose hands hit the wrong key, or who cannot take in a long form at a glance make more of them and notice fewer. When the action is final, a small slip becomes a flight on the wrong day.

## How to implement

Take the first option on this list that you can offer.

1. **Undo.** Move deleted items to a bin and delete them for good later. Hold an order for a stated period in which it can be changed or cancelled, and say how long that is.
2. **Review.** End a multi-step form with a page that shows everything the user entered, in plain words, along with the total price. Next to each section put a link to change it. It should lead straight back to the review page afterwards, with [nothing to type again](/spec/accessibility/redundant-entry/).
3. **Confirm.** For a single irreversible action, use a [dialog](/spec/foundations/dialog-element/) that names the action and what follows: "Delete the project Harbour and its 214 files? This cannot be undone." Label the buttons "Delete project" and "Keep project", not "Yes" and "No".

Whichever you choose:

- **Point out unusual values.** "You are booking for 11 people" or "Your return date is before your departure date" catches errors that a format check cannot.
- **Say what the last button does.** Use a specific label such as “Pay €75” or “Submit final answers”. A button labelled “Next” gives no warning that the decision is final.
- **Prevent double submissions.** Make sure on the server that a second click does not place a second order.
- **Confirm the result** on screen and by email, with a way to correct it.

This site has no checkout, contracts or tests. The checklist stores progress in the browser and lets you change any tick.

## Common mistakes

- A review page that lists the data but has no way to change it.
- A Back button that empties the form.
- "Are you sure?" with no mention of what is about to happen.
- Making the destructive button the one that has focus when the dialog opens.
- Treating a confirmation email as the safety net when it offers no way to cancel.

## Verification

- List every action on the site that costs money, commits someone, or removes their data. For each one, name which of the three options it has.
- Use a test order with a deliberate but valid mistake. See where you could notice it, and how many steps it takes to fix.
- From the review page, change one field and check that the rest is still there.
- In a test checkout, click the final button twice and confirm only one order is created.
