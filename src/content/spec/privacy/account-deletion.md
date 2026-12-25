---
title: "Account and data deletion"
slug: account-deletion
category: privacy
summary: "If people can create an account on your site, let them delete it there too: easy to find, without contacting support, and with a clear statement of what is erased, what is kept and why."
status: recommended
order: 70
appliesTo: [all]
relatedSlugs: [privacy-policy, data-minimization, security/clear-site-data]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Privacy Principles"
    url: "https://www.w3.org/TR/privacy-principles/"
    publisher: "W3C"
  - title: "GDPR Article 17 — Right to erasure (‘right to be forgotten’)"
    url: "https://gdpr-info.eu/art-17-gdpr/"
    publisher: "EU GDPR"
  - title: "2025 Coordinated Enforcement Action — Implementation of the right to erasure by controllers"
    url: "https://www.edpb.europa.eu/system/files/2026-02/edpb_cef-report_2025_right-to-erasure_en.pdf"
    publisher: "EDPB"
  - title: "Understanding Google Play’s app account deletion requirements"
    url: "https://support.google.com/googleplay/android-developer/answer/13327111"
    publisher: "Google Play"
---

## What it is

A page or setting on your website where a signed-in visitor can delete their account and the personal data that belongs to it.

Three things are often confused with it, and none of them is deletion:

- **Deactivating** hides a profile and keeps everything behind it.
- **Unsubscribing** stops the email and keeps the record.
- **Closing an account** ends access to it. Whether the data goes as well depends on what you do next.

European data protection authorities checked how 764 organisations handle erasure and found this confusion among them: some thought that letting people delete an account or an app was enough, while the personal data stayed in their systems. An account is one of the places where data lives, not all of them.

**Applies only if your site has accounts.** A site without them can still hold personal data and has to answer requests to erase it, but does not need this page.

## Why it matters

- **It is the visitor's data.** The W3C Privacy Principles name erasing data about yourself as a right, whether or not you stop using the service.
- **The law often requires the result.** Article 17 of the GDPR gives people a right to erasure "without undue delay" in a list of cases, and a list of exceptions. It does not require a button. A button is the cheapest way to comply, because a request by email has to be read, verified and carried out by hand.
- **App stores ask for it.** An Android app in Google Play that lets people create an account must also link to a web page where they can request deletion, and that page may not send them back to the app first.
- **Old accounts are a risk.** Data nobody uses can still leak.

This page describes what a visitor should find on the site. It is not legal advice: what you must erase, what you must keep and for how long depends on where you operate.

## How to implement

- **Put it where people look.** Account settings, under a plain label such as "Delete account". Link to it from the [privacy policy](/spec/privacy/privacy-policy/) and the help pages.
- **Let people finish it themselves.** No phone call, no letter, no chat with a retention team. If you need a manual step, offer a form and say how long it takes.
- **Say what will happen before they confirm.** What is deleted, what is kept, why and for how long. Invoices are the usual example of data you have to keep. If they have to do something first, such as cancelling a subscription, say so and link to it.
- **Offer an export first** when people have made or stored something they may want to keep.
- **Confirm identity in proportion.** Asking a signed-in person to enter their password or use their [passkey](/spec/security/passkeys/) again is enough. Do not ask for a copy of an identity document that you never needed before.
- **Make it hard to do by accident, not hard to do.** One clear confirmation. A grace period in which people can change their mind is fine if you say that it exists and when it ends.
- **Delete everywhere.** Include search indexes, mailing lists, analytics profiles and the services you share data with. Data in backups disappears when the backup expires: say when that is, and make sure that restoring one does not bring the account back.
- **Confirm the result.** Show a page and send one last email. End every session, and send [`Clear-Site-Data`](/spec/security/clear-site-data/) so that nothing stays behind in the browser.

This site does not ship it: we have no accounts.

## Common mistakes

- **Marking the row as deleted and keeping the data.** The visitor sees an error on signing in, and you still hold everything.
- **Hiding the option.** A deletion page that only turns up in a web search is not easy to find.
- **Guilt and mazes.** Several screens of "are you sure?", or a button in pale grey beside a bright "Keep my account".
- **Offering it in the app only.** Someone who removed the app cannot reach it.
- **Leaving public content in limbo.** Decide whether reviews, comments and posts are removed or made anonymous, and say which.
- **Calling it anonymous because the name is gone.** An email address, order number or device identifier still points to a person.

## Verification

- Create a test account, add some data, and delete the account using only what the site offers. Count the steps from the home page.
- Try to sign in and to reset the password afterwards. Neither should find the account.
- Open the old profile address, and search the site for the test name.
- Check that the test address has gone from the mailing list and from connected services.
- Compare what the confirmation says with what the privacy policy says about retention.
