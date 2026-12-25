---
title: "Names, addresses and phone numbers"
slug: names-and-addresses
category: i18n
summary: "Forms should accept names, addresses and phone numbers as people write them: any script, any length, with no required surname, postcode or street number."
status: recommended
order: 42
appliesTo: [all]
relatedSlugs: [autofill, form-errors, form-labels, locale-content, data-minimization]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Personal names around the world"
    url: "https://www.w3.org/International/questions/qa-personal-names"
    publisher: "W3C Internationalization"
  - title: "Address formats around the world"
    url: "https://www.w3.org/International/questions/qa-address-formats"
    publisher: "W3C Internationalization"
  - title: "RFC 3966 — The tel URI for Telephone Numbers"
    url: "https://www.rfc-editor.org/rfc/rfc3966.html"
    publisher: "IETF"
  - title: "MDN — autocomplete HTML attribute"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete"
    publisher: "MDN"
---

## What it is

Every form that asks who someone is or where they live makes assumptions about the answer. This page is about not turning those assumptions into rules that reject real people.

The wrong belief is that everyone has a first name and a last name, in that order, and lives at a street number with a postcode. In practice:

- In parts of Southern India, Malaysia and Indonesia, many people have a **given name only**.
- In China, Japan, Korea and Hungary the **family name comes first**. So "first name" can mean the wrong part.
- Spanish and Portuguese names often have **two or more family names**.
- Some names are **one letter long**. Others are far longer than the field.
- Some addresses have **no street or house number**, only a house name and a village.
- **Not every country uses postal codes.** Angola is one that does not.

## Why it matters

When a form refuses someone's real name, they either leave or type something false to get past it. W3C describes people entering "." or "Mr." in a required family-name field. That is a lost customer, or a record that no longer matches their passport, bank card or parcel.

The person can do nothing about it. They did not make a mistake, so an [error message](/spec/accessibility/form-errors/) cannot help them fix it.

## How to implement

### Names

Use one field unless you really need the parts:

```html
<label for="name">Full name</label>
<input id="name" name="name" autocomplete="name">

<label for="call">What should we call you? (optional)</label>
<input id="call" name="call" autocomplete="nickname">
```

- **Ask how to address people** instead of taking the first word of the full name. "Dear María" and "Dear Mr. Nguyễn" can both be wrong.
- **If you must split**, for example because an airline or bank requires it, use "Given names" and "Family name" as labels, not "First" and "Last". Do not require the family name.
- **Accept** spaces, hyphens, apostrophes, full stops, accents and other scripts. Accept a single letter.
- **Keep the capitals as typed.** "McNamara" and "van der Waals" are correct. Do not force capitals or change them.
- **If you need Latin letters**, such as for a ticket, say so next to the field, and explain that it should match the passport. Where you also want the original name, ask for both.
- **Titles are optional**, or better, not asked for.

### Addresses

- **Ask for the country first**, so that the rest of the form can adapt to it.
- **Offer three or four free lines** with general labels: "Address line 1", not "Street and number".
- **Make the postal code optional** for countries without one. Accept letters, spaces and hyphens, in any case. Normalise on the server, and do not reject what you can clean up.
- **Do not require a state or province** where a country does not use one in addresses.
- **Leave room for delivery notes.** In some places "behind the old church" is the address.
- **Accept the local script.** It is what the local courier reads.

### Phone numbers

- Use one field with `type="tel"` and `autocomplete="tel"`. Accept spaces, brackets, hyphens and a leading `+`, and remove the punctuation yourself.
- Store the international form, such as `+31201234567`: a plus sign, the country code and the number, as defined by ITU-T E.164. It is also the form to use in `tel:` links, because it works from any country. If someone enters a national number, use the country they chose to complete it, and show the result.
- Do not demand a fixed number of digits. Lengths differ between countries and within them.

### Storage

Store text as UTF-8 and size columns in characters, with room to spare. Do not guess the parts of a name from a full name; the rules differ per culture. And only [ask for what you use](/spec/privacy/data-minimization/): a newsletter needs no surname.

This site has no forms that ask for personal details, so there is nothing here to ship.

## Common mistakes

- A pattern such as `[A-Za-z]+` on a name field. It rejects O'Brien, Zoë, Jean-Luc and 小林康宏.
- A warning that a name "looks too short", or that blocks the form because it does.
- A state drop-down with only US states, required for every country.
- "ZIP code" as a label with a five-digit rule on an international form.
- Splitting one name field into two on the server at the first space.
- Assuming that people in one family share a surname, for example to link accounts.

## Verification

- Complete the form as each of these: "Suharto" with no family name, "María José Carreño Quiñones", "毛泽东", "O'Brien-van der Berg", and a one-letter name.
- Enter an address in Angola without a postal code, one in Japan in Japanese, and one in the UK with a house name instead of a number.
- Check the confirmation page, the email and the label: the text should come back exactly as typed.
