---
title: "Qualifying outbound links"
slug: qualify-outbound-links
category: seo
summary: "Mark paid links with rel=\"sponsored\", links added by users with rel=\"ugc\", and links you do not want to vouch for with rel=\"nofollow\". Leave ordinary editorial links alone."
status: recommended
order: 95
appliesTo: [all]
relatedSlugs: [internal-linking, link-text, meta-robots]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "HTML Living Standard — Link type \"nofollow\""
    url: "https://html.spec.whatwg.org/multipage/links.html#link-type-nofollow"
    publisher: "WHATWG"
  - title: "Qualify Outbound Links for SEO"
    url: "https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links"
    publisher: "Google Search Central"
  - title: "Prevent User-Generated Spam on Your Site"
    url: "https://developers.google.com/search/docs/monitor-debug/prevent-abuse"
    publisher: "Google Search Central"
  - title: "SEO — Web Almanac 2025"
    url: "https://almanac.httparchive.org/en/2025/seo"
    publisher: "HTTP Archive"
---

## What it is

A normal link to another site reads as a recommendation: search engines assume that you chose it. When that is not the case, a `rel` value on the link says so.

| Value | Use it for |
| --- | --- |
| `sponsored` | Adverts, paid placements and other links you were compensated for |
| `ugc` | Links in comments, forum posts, reviews and other content your users submit |
| `nofollow` | Other links you do not want to be associated with |

```html
<a href="https://shop.example/boots" rel="sponsored">Trail boots</a>
<a href="https://blog.example/post" rel="ugc nofollow">my write-up</a>
```

The HTML Standard defines `nofollow`: the link is not endorsed by the author, or is there mainly because of a commercial relationship. `sponsored` and `ugc` are not in the standard; they are more precise values that Google asks for.

**This is not a way to hold on to ranking.** Some sites add `nofollow` to every external link, in the belief that each link gives something away. Google asks for the opposite: a link you expect it to follow normally needs no `rel` value. Marking good sources as untrusted only misinforms whoever reads the markup.

These values also have nothing to do with `noopener` and `noreferrer`, which control what the linked page can learn about yours. Those concern security and privacy, not endorsement.

## Why it matters

- **Paid links must be marked.** Google treats buying or selling links for ranking as link spam. It accepts advertising and sponsorship links as long as they carry `sponsored` or `nofollow`.
- **Open comment forms attract link spam.** Much of it exists only to place a link. Marking submitted links removes most of the reward, and keeps you from appearing to recommend what a stranger posted.
- **The precise values are rarely used.** The 2025 Web Almanac found `nofollow` on 32.3% of mobile pages, and `sponsored` and `ugc` on 0.5% each. `nofollow` is still accepted for paid links, so there is no need to rework old pages.

## How to implement

- **Set it where the link is made.** Add `ugc` in the template that renders user content, and `sponsored` in the advert or affiliate component, so that nobody has to remember.
- **Combine values with a space.** `rel="ugc nofollow"` also covers tools that know only the older value.
- **Leave editorial links unmarked**, including links to sources, partners you chose freely, and competitors.
- **Trust can be earned.** You may drop `ugc` for contributors with a good record.
- **Back it up with moderation.** For posts by new accounts, Google suggests `noindex` on the page until the user has built a reputation.
- **Tell your readers as well.** `rel="sponsored"` is invisible to them. A paid link also needs a label on the page.

Do not use these values on links within your own site. To keep crawlers away from your own pages, use [`robots.txt`](/spec/seo/robots-txt/); see [internal linking](/spec/seo/internal-linking/).

This site does not use them: it has no paid links and no user comments, and it chooses every source it links to.

## Common mistakes

- Adding `nofollow` to all external links by default.
- Letting users set `rel` themselves, or keeping the value they submit.
- Treating `nofollow` as a block. The page can still be crawled and indexed through other links.
- Overwriting `rel="sponsored"` with a script that adds `noopener` to every external link. Append to the list instead of replacing it.

## Verification

- Post a comment with a link on a test page and inspect the result. The `<a>` should have `ugc` or `nofollow`.
- List the external links on a page that contains adverts or affiliate links, and confirm that each paid one is marked. In the browser console:

```js
[...document.links]
  .filter((a) => a.host !== location.host)
  .map((a) => [a.rel, a.href]);
```

- Check the same page for editorial links that carry `nofollow` for no reason.
