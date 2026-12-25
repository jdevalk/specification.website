---
title: "Safe HTTP methods and CSRF"
slug: safe-methods-and-csrf
category: security
summary: "A GET request must never change anything. Every request that does change something must prove that it came from your own site and not from a page the visitor happened to have open."
status: required
order: 102
appliesTo: [all]
relatedSlugs: [fetch-metadata, cookie-attributes, speculation-rules, frame-ancestors]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9110 — HTTP Semantics, Safe Methods"
    url: "https://www.rfc-editor.org/rfc/rfc9110.html#name-safe-methods"
    publisher: "IETF"
  - title: "Cross-site request forgery (CSRF)"
    url: "https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/CSRF"
    publisher: "MDN"
  - title: "Cross-Site Request Forgery Prevention Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "RFC 8058 — Signaling One-Click Functionality for List Email Headers"
    url: "https://www.rfc-editor.org/rfc/rfc8058.html"
    publisher: "IETF"
---

## What it is

Two rules that belong together.

**Safe methods only read.** HTTP calls `GET`, `HEAD`, `OPTIONS` and `TRACE` safe: whoever sends one is asking to see something, not to change it. If a URL such as `/page?do=delete` performs an action, RFC 9110 says the owner **must** disable that action for safe methods.

**Everything else must come from your own site.** A browser attaches your visitor's cookies to a request even when another website caused it. That website can therefore submit a hidden form to yours, and your server sees a signed-in user. This is cross-site request forgery (CSRF).

## Why it matters

**Links are followed by machines.** Search crawlers, browsers that load a page before it is clicked, and AI agents all fetch URLs with `GET`. Mail filters do too: RFC 8058 exists because anti-spam software opened unsubscribe links and removed people from lists they wanted to be on. A "delete" or "log out" link will be triggered by something that never meant to.

**Forged requests act as the visitor.** Without protection, a page on another site can change an email address, place an order or delete an account, while the visitor sees nothing.

Two beliefs leave sites open:

- **"We use `POST`, so we are safe."** Any site can submit a form to yours with `POST`. The method keeps machines away, not attackers.
- **"Browsers fixed this with `SameSite`."** Only partly. Chromium browsers treat a cookie without the attribute as `Lax`. Firefox and Safari do not. Even an explicit `Lax` cookie is sent when another site navigates the visitor to a `GET` URL, and `SameSite` trusts all of your subdomains.

## How to implement

**Keep `GET` read-only.** Use a form with `method="post"`, or a `POST`, `PUT`, `PATCH` or `DELETE` request, for anything that changes data. That includes logging out and unsubscribing. Keeping an access log is fine; the visitor did not ask for that.

**For links in email, let the link open a page and let a button do the work.** The page answers `GET` and shows what will happen. The button sends a `POST`.

**Check where each change comes from.** Use at least one of these on every request that changes something for a signed-in user, and check it on the server:

- **A CSRF token.** The server puts an unpredictable value in the form and rejects a submission without it. Most web frameworks have this built in. Use theirs, and make sure it is switched on.
- **[Fetch Metadata](/spec/security/fetch-metadata/).** The browser says in `Sec-Fetch-Site` whether the request came from your own origin. Reject changes marked `cross-site`, and decide what to do when the header is missing: fall back to comparing `Origin`, or to a token.
- **A request that a form cannot make.** If your own JavaScript sends the change, require a JSON `Content-Type` or a custom header, and refuse the request without it. Browsers ask permission before sending such a request to another origin. This works only as long as your [CORS](https://fetch.spec.whatwg.org/#http-cors-protocol) headers do not give that permission away.

**Add [`SameSite`](/spec/security/cookie-attributes/) as a second layer.** Set it explicitly: `Lax` at least, or `Strict` for cookies that authorise changes.

This site ships the first rule. No `GET` here changes anything a visitor could notice, and the endpoints that accept submissions take `POST` only. It has no accounts or cookies, so there is no session to forge.

## Common mistakes

- "Delete", "log out" or "unsubscribe" as a plain link.
- A handler that accepts either method, so that a rejected `POST` works as a `GET`. Framework "method override" options can do the same.
- Protecting account pages but not the login form. An attacker can sign a visitor in to the attacker's own account and collect what they enter.
- Sending the token in the URL, where it ends up in logs and history.
- Reading the token but not rejecting the request when it is missing.
- Expecting CSRF protection to survive script injection. A script running on your own page can read the token.

## Verification

- Crawl the site while signed in to a test account, with a tool that follows every link. Nothing should have changed.
- For each form that changes something, repeat the request without the token, and then with a wrong one. Expect a refusal, usually `403`.
- Repeat it with `GET` instead of `POST`. Expect `405`, or a page that only shows information.
- Submit it from a small HTML page on another domain. It must be refused in Firefox and Safari as well as in Chrome.
