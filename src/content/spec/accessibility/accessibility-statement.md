---
title: "Accessibility statement"
slug: accessibility-statement
category: accessibility
summary: "Publish a page that names the accessibility standard you work to, lists the known problems in plain words, and tells people who are stuck how to reach you. Link to it from every page."
status: recommended
order: 165
appliesTo: [all]
relatedSlugs: [accessibility-overlays, consistent-help, privacy-policy]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Developing an Accessibility Statement"
    url: "https://www.w3.org/WAI/planning/statements/"
    publisher: "W3C Web Accessibility Initiative"
  - title: "Directive (EU) 2016/2102 on the accessibility of the websites and mobile applications of public sector bodies"
    url: "https://eur-lex.europa.eu/eli/dir/2016/2102/oj"
    publisher: "European Union"
  - title: "Directive (EU) 2019/882 on the accessibility requirements for products and services"
    url: "https://eur-lex.europa.eu/eli/dir/2019/882/oj"
    publisher: "European Union"
---

## What it is

An accessibility statement is a public page about how accessible your site is right now. It names the standard you work to, the parts that do not work for everyone yet, and a way to reach you when something blocks a visitor.

It is easy to mistake for a claim of perfection, and so to put off until the site is finished. W3C says the opposite: statements "are not technical assessments or declarations of conformity". The known gaps are the most useful part of the page. Nor does publishing one fix anything, any more than an [overlay](/spec/accessibility/accessibility-overlays/) does. It describes the site; the work on the site is separate.

## Why it matters

People usually open this page because they have already hit a problem. A good statement saves them time: it says whether the problem is known, whether there is another way to do the same thing, and who can help. Without it they are left to guess, or to leave.

In some cases the law asks for it:

- **Public sector bodies in the EU** must publish a statement and update it regularly, under Article 7 of the Web Accessibility Directive. The directive prescribes the contents: what is not accessible and why, a feedback mechanism, and a link to the enforcement procedure.
- **Businesses covered by the European Accessibility Act**, which has applied to services such as e-commerce since 28 June 2025, must tell the public how the service meets the accessibility requirements. The Act never uses the term "accessibility statement". Annex V asks for this information in the general terms and conditions or an equivalent document, so a voluntary statement does not automatically satisfy it. Microenterprises providing services are exempt.

Other countries have their own rules. Check the ones that apply to you; this page is not legal advice.

## How to implement

W3C lists three things as the minimum:

- **A commitment** to accessibility for people with disabilities.
- **The standard applied**, with version and level, such as WCAG 2.2 level AA.
- **Contact information** for people who run into a problem.

It also advises adding:

- **Known limitations**, with an alternative where you have one.
- **Measures you take**, such as testing with disabled users.
- **Technical prerequisites and tested environments**, such as browsers and screen readers.
- **Applicable laws and policies**.

Write for visitors, not for auditors. "Our videos do not have captions" helps someone; "Success Criterion 1.2.2 is not met" does not.

```html
<h2>Known problems</h2>
<ul>
  <li>
    Videos from before 2024 do not have captions. Email us and we will send
    you a transcript.
  </li>
  <li>
    The map on the contact page does not work with a keyboard. The address and
    directions are written out below it.
  </li>
</ul>
```

Link to the page from the footer, and use the same link text everywhere. The page itself must be accessible, and so must the contact route: a form that cannot be completed with a keyboard is no help to someone reporting a keyboard problem. Date the statement, and review it whenever the site changes substantially.

This site does not publish one yet. A statement makes claims about testing and support that only the people running the site can make.

## Common mistakes

- Claiming full conformance on the strength of an automated scan. Tools find only some of the problems.
- Copying a template and leaving out the known problems, so visitors find them for themselves.
- Listing a contact address nobody reads.
- Naming a standard without its version or level.
- Writing it once and leaving it, so it describes a site that no longer exists.

## Verification

- Starting from the home page and from a deep page, find the statement using only the keyboard.
- Check that it names a standard with version and level, a contact route, and a date.
- Try a few of the listed problems, and look for problems it does not mention.
- Send a message through the contact route and see whether someone answers.
