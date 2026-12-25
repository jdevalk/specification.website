---
title: "Accessible PDFs and downloads"
slug: accessible-documents
category: accessibility
summary: "Publish information as a web page first. When you do need a PDF, give it tags, a title, a language, a sensible reading order and real text, and say on the link what the visitor is about to download."
status: recommended
order: 142
appliesTo: [all]
relatedSlugs: [link-text, document-language, data-tables, image-alt-text]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "All WCAG 2.2 Techniques"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/#pdf"
    publisher: "W3C"
  - title: "PDF3: Ensuring correct tab and reading order in PDF documents"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/pdf/PDF3"
    publisher: "W3C"
  - title: "RFC 8118 — The application/pdf Media Type"
    url: "https://www.rfc-editor.org/rfc/rfc8118.html"
    publisher: "IETF"
  - title: "Publishing accessible documents"
    url: "https://www.gov.uk/guidance/publishing-accessible-documents"
    publisher: "GOV.UK"
---

## What it is

Many sites keep part of their content in files: a menu, a price list, an annual report, an application form. To a visitor these are part of the site, and the same accessibility rules apply.

That is where the misunderstanding starts. WCAG is not limited to HTML. It covers web content in general, it names PDF as an example, and W3C publishes 23 techniques for PDF alone.

The first choice is not a better PDF but a web page. HTML adapts to the reader's screen, text size and colours, and a PDF mostly does not. The PDF can still be there as a second version, for printing or archiving.

## Why it matters

A PDF holds instructions for drawing a page. Without extra structure, a screen reader does not know what is a heading, which cell belongs to which column, or in which order to read two columns of text. A scanned page is worse: it is only a picture, and there is nothing to read out at all.

On a phone, a page designed for A4 means zooming in and panning from side to side.

These files are also easy to overlook. Most automated accessibility checks look at your HTML and never open a download.

There may be a legal side as well. In the EU, the directives on [public sector websites](https://eur-lex.europa.eu/eli/dir/2016/2102/oj) and on [products and services](https://eur-lex.europa.eu/eli/dir/2019/882/oj), which includes online shops, exempt PDF and office files only if they were published before 23 September 2018 and 28 June 2025 respectively.

## How to implement

**Decide whether it should be a file.** If people are meant to read it on screen, publish a page. If they are meant to fill it in, build a web form.

**If you do publish a PDF, start from the source document.** Use real heading styles, lists and table headers in the word processor, and add alt text to images there. Then export as a *tagged* PDF, not by printing to PDF. Repairing a bad PDF afterwards takes far longer.

The file needs:

- **Tags**, which mark headings, lists, tables and paragraphs.
- **A reading order** that matches the meaning, especially with columns and sidebars.
- **A title**, set in the document properties, with the option to show that title instead of the file name.
- **A language**, so that a screen reader uses the right pronunciation.
- **Real text.** Run text recognition on scans, and correct the result.
- **Alternative text** for images, and header cells in tables.
- **Labels** on form fields, if there are any.
- **Bookmarks**, if it is longer than a few pages.

[PDF/UA](https://www.rfc-editor.org/rfc/rfc8118.html), the ISO 14289 standard, turns this into a checkable format for accessible PDF. PDF/A is something else: it is for archiving, and does not by itself make a file accessible.

**Tell people what they will get.** Put the format and the size in the link: "Annual report 2025 (PDF, 2.4 MB)". See [link text](/spec/accessibility/link-text/).

The same goes for word-processor files, spreadsheets and presentations: headings, table headers, alt text, a title and a language.

This site publishes no PDFs. Every page is HTML, with a Markdown version beside it.

## Common mistakes

- Uploading a scan of a printed letter.
- Making text look like a heading by making it bold and larger. The export has nothing to tag.
- Offering the PDF as the *only* version, with a note asking people to email for an accessible one.
- Leaving the title as "Microsoft Word - final_v3.docx".
- Embedding a PDF in the page and counting it as web content. It is still a PDF.

## Verification

- List the documents on your site. A search engine query such as `site:example.com filetype:pdf` is a quick start.
- Open one and select a paragraph of text. If you cannot, it is a scan.
- Look at the document properties for the title, the language and "Tagged PDF: Yes".
- Run the accessibility checker of your PDF editor or office suite. It finds missing tags, but cannot tell whether the reading order makes sense.
- Listen to the first two pages with a screen reader.
