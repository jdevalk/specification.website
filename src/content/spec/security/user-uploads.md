---
title: "Serving user-uploaded files"
slug: user-uploads
category: security
summary: "Files that visitors upload can carry code. Serve them from a separate domain, with a content type you chose yourself, nosniff, and Content-Disposition: attachment unless they are safe to show."
status: recommended
order: 55
appliesTo: [all]
relatedSlugs: [x-content-type-options, content-security-policy, cookie-attributes, data-minimization]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Standard — The iframe element, sandbox"
    url: "https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-sandbox"
    publisher: "WHATWG"
  - title: "Scalable Vector Graphics (SVG) 2 — Conformance Criteria"
    url: "https://www.w3.org/TR/SVG2/conform.html"
    publisher: "W3C"
  - title: "HTTP Security Response Headers Cheat Sheet — Secure File Download Headers"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html#secure-file-download-headers"
    publisher: "OWASP"
  - title: "File Upload Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html"
    publisher: "OWASP"
---

## What it is

If visitors can upload an avatar, an attachment or a CV, your site publishes files written by strangers. This page is about how those files are **served**. What happens on the server, such as scanning, storage and size limits, is covered by OWASP's File Upload Cheat Sheet.

**Applies only if your site accepts files and serves them to a browser again.**

The danger is a file that the browser treats as a page. An HTML file opened from `https://example.com/uploads/` runs as part of `example.com`. Its scripts can do whatever the signed-in visitor can do.

**"We only accept images" does not solve it.** SVG is an image format and also a document that can contain scripts. Shown with `<img>`, its scripts do not run. Opened directly at its own address, they do. `nosniff` does not help here, because `image/svg+xml` is the correct type.

## Why it matters

- **One upload can reach every visitor.** The attacker uploads a file and shares the link. It is on your domain, so people and filters trust it.
- **Checks at upload time miss things.** The file name and the content type come from the uploader, and both can be false. Headers on the response still work after a bad file has slipped through.

## How to implement

**1. Use a separate domain.** Serve uploads from, for example, `example-files.net`. A script in an uploaded file then runs on a domain with nothing worth stealing. A subdomain is weaker: cookies set for all of `example.com` are sent to it, and `SameSite` treats it as your own site. Never set cookies on the upload domain.

**2. Send headers that leave nothing to guess:**

```http
Content-Type: application/pdf
X-Content-Type-Options: nosniff
Content-Disposition: attachment; filename="report.pdf"
```

- **`Content-Type`** comes from your own check of the file, never from the uploader. Use `application/octet-stream` when you do not know.
- **[`nosniff`](/spec/security/x-content-type-options/)** stops the browser from second-guessing that type.
- **`Content-Disposition: attachment`** downloads the file instead of opening it.

**3. Show only what is safe to show.** JPEG, PNG, WebP, AVIF, audio and video can be shown on the page. HTML, SVG, XML and anything unknown should always be a download, or carry this as well:

```http
Content-Security-Policy: sandbox; default-src 'none'
```

It opens the file without scripts and cuts it off from the origin that serves it.

**4. Choose the file name yourself.** Store the file under a random name. If you send the original back in `Content-Disposition`, remove or encode quotes, line breaks and path characters.

**5. Remove hidden data.** Photos often contain the place where they were taken. Strip it before others can download the file, unless [you need to keep it](/spec/privacy/data-minimization/). Converting each image to a new file does this, and throws away most unwanted content too.

**6. Protect private files with a permission check** on each request, or with a signed link that expires. A long random address is not access control: it ends up in histories, messages and logs.

This site does not ship it: it accepts no uploads.

## Common mistakes

- Checking the extension or the uploader's content type, and trusting the result.
- Allowing SVG avatars from the main domain.
- Moving uploads to a CDN and losing the headers there. Set them on the storage or the CDN itself.
- Serving uploads from a folder where the server runs scripts. An uploaded script must never be executed.
- Setting the safe headers for images only, and forgetting the "download original" link.

## Verification

Upload three files to a test account: an ordinary image, an SVG with a harmless script such as `alert(1)`, and an HTML file named `photo.jpg`. Then:

- Open each file at its own address. Nothing runs.
- `curl -sI <address of the file>` shows the content type you expect, `nosniff`, and `attachment` for anything that is not a safe image, audio or video file.
- The address is not on your main domain, and the request carries no cookies.
- Download a photo that had a location in it, and confirm that the location is gone.
