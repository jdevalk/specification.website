---
title: "Range requests"
slug: range-requests
category: performance
summary: "Answer Range requests on video, audio, PDFs and large downloads with 206 Partial Content, so players can seek and interrupted downloads can resume without starting again."
status: recommended
order: 54
appliesTo: [all]
relatedSlugs: [conditional-requests, cache-control, compression, digest-fields]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "RFC 9110 §14 — Range Requests"
    url: "https://www.rfc-editor.org/rfc/rfc9110.html#section-14"
    publisher: "IETF"
  - title: "MDN — HTTP range requests"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests"
    publisher: "MDN"
  - title: "Creating Video (Safari Web Content Guide, archived)"
    url: "https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/CreatingVideoforSafarioniPhone/CreatingVideoforSafarioniPhone.html"
    publisher: "Apple Developer"
---

## What it is

A range request asks for part of a file instead of all of it. The client names the bytes it wants in a `Range` header, and a server that supports ranges answers `206 Partial Content` with only those bytes:

```http
GET /talk.mp4 HTTP/1.1
Range: bytes=0-1023

HTTP/1.1 206 Partial Content
Content-Range: bytes 0-1023/52428800
Content-Length: 1024
```

`Content-Length` is the size of this part. `Content-Range` says where the part belongs and how large the whole file is.

A server that ignores the header answers `200` with the whole file. That is legal: range support is an optional part of HTTP, and RFC 9110 says only that servers "ought to support byte ranges when possible". So nothing reports an error when it is missing. The player or download manager simply gets worse.

`Accept-Ranges: bytes` is easily mistaken for proof of support. It is an advertisement. RFC 9110 tells clients not to assume from it that a range request will get a partial response, because a different server or cache may handle the next request. Clients may also send `Range` without ever having seen the header.

## Why it matters

- **Seeking.** A player that jumps to minute 40 can ask for the bytes at minute 40. Without ranges, it has to download everything before them.
- **iPhones and iPads.** Apple's guide for web video, now archived, states that servers hosting media for iOS "must support byte-range requests".
- **Resuming.** A download that breaks at 90% can fetch the last 10%.
- **Reading part of a file.** A PDF viewer can show one page of a long document without fetching the rest.

## How to implement

Most servers and CDNs do this for static files without configuration. The files to check are the ones something else delivers: a script that checks a login first, a function that streams from storage, or a proxy in front of either. That code has to handle the header itself, or hand the file back to a server that does.

If you handle `Range` yourself:

- **Answer a valid range with `206`**, the requested bytes, and `Content-Range` with the full length. Repeat the `ETag`, `Cache-Control`, `Expires` and `Vary` you would have sent with a `200`.
- **Answer a range beyond the end of the file with `416 Range Not Satisfiable`** and `Content-Range: bytes */<length>`.
- **Honour `If-Range`.** A client resuming a download sends the validator it saved. If it still matches, send the part; if the file has changed, send the whole new file with `200`. This needs a strong [validator](/spec/performance/conditional-requests/): without one, a resumed download can join halves of two different versions.
- **Send `Accept-Ranges: bytes`** where ranges work, so that clients know to try.
- **Limit abuse.** You may ignore or reject requests for many small or overlapping ranges.

HTML, CSS and scripts do not need this. They are small and are read whole.

This site honours ranges on its largest download, [`/okf.tar.gz`](/okf.tar.gz), but only because of the CDN cache in front of it. In December 2026 the public URL answered `206` with 100 bytes; the hosting platform behind it, asked directly, answered `200` with the whole file. Test the address your visitors use.

## Common mistakes

- **Trusting the `Accept-Ranges` header** instead of sending a range request.
- **Answering `200` with only part of the file.** The client takes the fragment for the complete file.
- **Moving media behind a login script or function** and losing range support that the static server provided.
- **Ignoring `If-Range`**, so a file updated during a download arrives corrupted.

## Verification

Ask for the first 100 bytes and check what arrives:

```
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' \
  -H 'Range: bytes=0-99' https://example.com/talk.mp4
```

Expect `206 100`. A `200` with a large number means that the header was ignored. A `HEAD` request (`curl -I`) does not test this, because range handling is defined only for `GET`.

Then repeat it with `-H 'If-Range: "not-the-etag"'`, which should return `200` and the whole file. Test a file behind each route you use: static, authenticated and streamed.
