---
title: "/.well-known/passkey-endpoints"
slug: passkey-endpoints
category: well-known
summary: "A JSON document that gives password managers direct links to the pages where a user creates and manages passkeys. Only applicable if the site offers passkey sign-in; host it on the Relying Party ID and serve it without a redirect."
status: optional
order: 27
appliesTo: [all]
relatedSlugs: [passkeys, webauthn, change-password, well-known-overview]
updated: "2026-12-16T00:00:00.000Z"
sources:
  - title: "A Well-Known URL for Relying Party Passkey Endpoints (W3C Working Draft)"
    url: "https://www.w3.org/TR/passkey-endpoints/"
    publisher: "W3C Web Application Security Working Group"
  - title: "Promote passkey upgrades in Google Password Manager"
    url: "https://developers.google.com/identity/passkeys/developer-guides/upgrades"
    publisher: "Google for Developers"
  - title: "What's new in passkeys — WWDC25"
    url: "https://developer.apple.com/videos/play/wwdc2025/279/"
    publisher: "Apple Developer"
---

## What it is

`/.well-known/passkey-endpoints` is a JSON document that tells password managers two things about a site: that it supports [passkeys](/spec/security/passkeys/), and which pages to send a user to when they want to create or manage one.

```json
{
  "enroll": "https://example.com/account/passkeys/create",
  "manage": "https://example.com/account/passkeys"
}
```

It is easily confused with its neighbour. [`/.well-known/webauthn`](/spec/well-known/webauthn/) is read by the **browser** and grants permission: it lists the origins allowed to use your passkeys. `passkey-endpoints` is read by the **password manager** and grants nothing: it only holds links. Passkeys work without either file. The closer relative is [`/.well-known/change-password`](/spec/well-known/change-password/), with one difference that catches people out: that URL must redirect, and this one must not.

**Applies only if your site offers passkey sign-in.** Without it there is nothing to link to.

## Why it matters

Passkey settings tend to sit several levels deep in an account menu, so people who would happily switch from a password never find them. This file moves the prompt to where they already look at their credentials.

- **Google Password Manager** suggests a passkey when it holds a password for your site but no passkey, and links to your `enroll` page.
- **Apple's Passwords app** shows that a passkey upgrade is available on a saved password, with a button that opens the same page.

The specification is still a W3C Working Draft, and the name is not yet in the IANA registry. Support is already real on both sides, though: besides those two clients, large retail, travel and software sites publish the file.

## How to implement

- **Host it on the Relying Party ID.** If your RP ID is `example.com`, the URL is `https://example.com/.well-known/passkey-endpoints`, even when sign-in happens on `login.example.com`. Clients build the URL from the passkey's RP ID and look nowhere else.
- **Answer directly** with `200` and `Content-Type: application/json`. The specification forbids a redirect.
- **Include `enroll` and `manage`**, as absolute URLs. Every member is optional, and an empty object (`{}`) is valid: it says that you support passkeys without offering a link.
- **Handle signed-out visitors.** People arrive from another app, often without a session. Ask them to sign in, then return them to the page they were sent to.
- **Serve it to every client.** The request comes from an app or a background service, not necessarily from a browser.

The draft also defines members for narrower cases: `prfUsageDetails` links to a page explaining what a user loses by deleting a passkey that also encrypts their data, while `algUpgrade` and `capabilities` help clients move users to stronger signature algorithms.

Publishing the file may not be the last step. Google also asks sites to submit a form before its password manager shows the suggestion.

This site does not ship it: we have no accounts, so there are no passkeys to create.

## Common mistakes

- **Redirecting from the apex to `www`.** A site-wide redirect catches this path too. If the RP ID is `example.com`, exempt the path from the redirect.
- **Hosting the file on the sign-in subdomain** when the RP ID is the parent domain.
- **Returning the app's HTML shell with a `200`.** A catch-all route makes the file look present to a status check and unreadable to a client.
- **Linking to a generic account page**, which leaves the user to hunt for the setting the link was meant to skip.
- **Blocking it with bot protection**, which rejects the non-browser clients it exists for.

## Verification

```
curl -i https://example.com/.well-known/passkey-endpoints
```

Use your RP ID as the host and leave out `-L`, so that a redirect shows up instead of being followed. Expect `200`, `Content-Type: application/json` and a JSON object. Then open the `enroll` and `manage` URLs in a private window and confirm that each one returns you to the right page after signing in.
