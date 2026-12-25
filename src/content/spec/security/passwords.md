---
title: "Password forms and rules"
slug: passwords
category: security
summary: "Allow long passwords with any characters, refuse common and leaked ones, and do not force regular changes. Give the same answer whether or not an account exists."
status: recommended
order: 97
appliesTo: [all]
relatedSlugs: [passkeys, accessible-authentication, autofill, change-password, form-errors]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "NIST Special Publication 800-63B — Password Verifiers"
    url: "https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver"
    publisher: "NIST"
  - title: "Application Security Verification Standard 5.0 — V6 Authentication"
    url: "https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md"
    publisher: "OWASP"
  - title: "Authentication Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "Passwords"
    url: "https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Passwords"
    publisher: "MDN"
---

## What it is

The rules a site sets for passwords, and what its sign-up, sign-in and reset forms say back.

Most of us learned that a strong password has a capital, a digit and a symbol, and is replaced every 90 days. **Current standards forbid both rules.** NIST's guidelines, written for US government systems and followed far beyond them, say that a site must not demand a mix of character types and must not force regular changes. OWASP's verification standard agrees. People meet such rules in the most predictable way: `password` becomes `Password1!`.

What does make a password hard to guess is length, and not being on the list that attackers try first.

**Applies only if your site has password accounts.** [Passkeys](/spec/security/passkeys/) are the better option, and a password is usually still there as the fallback.

## Why it matters

- **Attackers start with known passwords:** the most common ones, and the ones leaked from other sites. A mix of characters does not stop either.
- **Forms can leak who your customers are.** "No account with this email address" lets anyone check a list of addresses against your site. For a clinic or a dating site, that answer alone does harm.

## How to implement

**Accept:**

- **Long passwords.** Allow at least 64 characters.
- **Any character**, including spaces, accents and emoji. Count each one as one character, and check the whole password. Never cut it short or change its case. The same accented letter can be stored in two ways, so apply Unicode normalisation (NFC) before hashing.

**Refuse:**

- **Short passwords.** NIST sets the minimum at 15 characters if the password is the only thing protecting the account, and at 8 if a second factor is always used. OWASP's lowest level accepts 8 and strongly recommends 15. Aim for 15.
- **Common and leaked passwords.** Compare each new password with a list. If it is on it, say so, and help the person choose another.

**Do not ask for:**

- a mix of capitals, digits and symbols;
- a new password on a schedule. Force a change only when there is evidence that the password has leaked;
- password hints or security questions.

**Give the same answer either way:**

- Sign-in: "The email address or password is incorrect", whichever one was wrong.
- Reset: "If there is an account for this address, we have sent a link", whether there is or not.
- Sign-up: show "Check your email to continue" in both cases. If the address is already registered, let the email say so.
- Keep the status code the same, and the response time as close as you can.

This has a cost: a person who mistyped their address gets less help. A site where membership is not sensitive may decide differently, but should do so on purpose.

**Slow down guessing.** Limit failed attempts for each account. NIST sets the ceiling at 100 in a row. Do not make it easy for a stranger to lock somebody else out.

**Help the tools.** Let people paste, support password managers and offer a "show password" button. See [accessible authentication](/spec/accessibility/accessible-authentication/) and [autofill](/spec/accessibility/autofill/). Point [`/.well-known/change-password`](/spec/well-known/change-password/) at the right page.

On the server, store passwords only as salted hashes, made by an algorithm designed for passwords.

This site does not ship it: it has no accounts.

## Common mistakes

- A maximum of 16 or 20 characters. It rejects good passphrases, and makes people wonder how the password is stored.
- Rejecting a password from a password manager because it has no digit, or has the "wrong" symbol.
- Hashing with bcrypt without handling its limit. Most versions take 72 bytes at most, and some silently ignore the rest.
- Hiding the answer on the sign-in form and giving it away on the sign-up form.
- Showing rules only after the form has been rejected. Put the minimum length next to the field.

## Verification

Use a test account.

- Set a passphrase of 64 characters with spaces and an accented letter, then sign in with it. Sign in again without the last character: it must fail.
- Try an entry from a public list of common passwords that meets your minimum length. It must be refused, with a reason.
- Try a long password in lower case only that is not on any list. It must be accepted.
- Sign in, reset and sign up once with an address that has an account and once with one that does not. Compare the text, the status code and the time taken.
