---
title: "Open redirects"
slug: open-redirects
category: security
summary: "Never send a visitor to an address taken from the URL without checking it. Accept only paths on your own site, or destinations on a list, and check them after parsing the address."
status: avoid
order: 104
appliesTo: [all]
relatedSlugs: [redirects, redirect-by, oauth-authorization-server]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Unvalidated Redirects and Forwards Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "RFC 9700 — Best Current Practice for OAuth 2.0 Security, Open Redirection"
    url: "https://www.rfc-editor.org/rfc/rfc9700.html#name-open-redirection"
    publisher: "IETF"
  - title: "URL Standard — URL parsing"
    url: "https://url.spec.whatwg.org/#url-parsing"
    publisher: "WHATWG"
---

## What it is

Many sites remember where a visitor was going. A sign-in page gets the address in the URL and sends the visitor there afterwards:

```
https://example.com/login?next=/account/orders
```

If the site accepts any value for `next`, it is an **open redirect**. Anyone can make a link that starts at your domain and ends on theirs:

```
https://example.com/login?next=https://attacker.example/login
```

The same happens with link trackers (`/out?url=`), language switchers, logout pages, and scripts that set `location` from a value in the URL. It has nothing to do with [redirects you configure yourself](/spec/seo/redirects/) from an old address to a new one. Those have a fixed destination.

## Why it matters

- **It lends your name to a phishing page.** The visitor checks the domain, sees yours, and signs in. The next page looks the same, but belongs to someone else and says the password was wrong.
- **It can leak sign-ins.** With OAuth, an open redirect can carry an access token or authorisation code to an attacker. RFC 9700 says that sites using OAuth **must not** have one.
- **It can run code.** If a script puts the value into `location`, an address that starts with `javascript:` runs on your page.

## How to implement

In order of preference:

1. **Do not take the destination from the URL.** Keep it in the session, or send a short name such as `next=orders` that the server looks up.
2. **Accept only paths on your own site.** Resolve the value against your own origin with a real URL parser, then check that the result still has your origin. If not, go to a fixed page such as the account home.
3. **For other sites, use a list.** Compare the scheme, host and port with destinations you have approved.
4. **If any destination must be possible**, show a page that names the site the visitor is about to go to, and let them click to continue.

**Parse first, then compare.** Checking the text of the address is the mistake behind most open redirects. "It starts with our domain" and "it starts with a slash" both sound right, and all of these get through:

| Value                              | Passes the check                    | Where the browser goes     |
| ---------------------------------- | ----------------------------------- | -------------------------- |
| `https://example.com.evil.example` | starts with `https://example.com`   | `example.com.evil.example` |
| `https://example.com@evil.example` | starts with `https://example.com`   | `evil.example`             |
| `//evil.example`                   | starts with `/`                     | `evil.example`             |
| `/\evil.example`                   | starts with `/` and not with `//`   | `evil.example`             |

Browsers read a backslash as a slash in web addresses, which explains the last one. A URL parser that follows the same rules sees all four for what they are. Redirect to the address the parser returned, not to the original text.

This site has no redirect that takes its destination from the visitor. Its redirects come from a fixed list.

## Common mistakes

- Checking on the way in to the sign-in page, but not again when the redirect happens.
- Blocking `http` and forgetting `//`.
- Allowing every subdomain. One that has been [forgotten or taken over](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/Subdomain_takeover) then becomes a way out.
- Treating a click tracker as harmless because it is only used in newsletters. Attackers can copy the link format.
- Registering a wildcard as an OAuth return address. RFC 9700 requires an exact match.

## Verification

- Search the code and the access logs for parameters such as `next`, `url`, `return`, `redirect`, `continue` and `dest`.
- For each one, try the four values from the table, plus `https://evil.example/`. The visitor must stay on your site or see a warning page:

```
curl -sI "https://example.com/login?next=//evil.example" | grep -i "^location"
```

- Many sites redirect only after a successful sign-in, so complete the sign-in with a test account too.
- In your scripts, check every place where `location` is set, or where `location.replace()` or `window.open()` is called, with a value from the URL.
