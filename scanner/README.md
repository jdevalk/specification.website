# Scanner

Checks a live website against [The Website Specification](https://specification.website). It reads the topics, their status and their titles straight from `src/content/spec/`, so changing a page's status changes what a scan reports, with no edit here.

## Use

Needs the Node version in `.node-version` and a Chromium for the browser checks.

```bash
cd scanner && npm ci && npx playwright-core install chromium
```

```bash
node bin/scan.mjs https://example.com
```

```bash
node bin/scan.mjs --sites sites.txt --out reports --fail-on never
```

`--out` writes JSON, Markdown and HTML per site. `--baseline old.json --fail-on regression` fails only on what got worse since an earlier scan, which is the useful mode for a recurring job. `--help` lists everything. To run it without installing anything, use the **Scan** workflow under GitHub Actions.

## What the answers mean

| Result         | Meaning                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Fail           | Broken, or a `required` thing is missing.                                                               |
| Improve        | A `recommended` thing is missing, or something works but not well.                                      |
| Couldn't check | The scanner could not look: blocked, timed out, no browser, no DNS. Never a verdict on the site.        |
| Check by hand  | Needs a person; the report says what to look at.                                                        |
| Pass           | The automated part holds. For partly automated topics the report still lists what is left for a person. |
| Not applicable | The topic does not concern this site, or an `optional` thing is not in use.                             |

There is no overall score on purpose. One number would hide how much was never checked.

A few limits to keep in mind:

- A scan samples pages (five by default, spread over the site's sections). It is not a crawl.
- Core Web Vitals come from one lab load, not from real users.
- Only public pages are seen. Nothing is submitted, and only GET requests are sent.
- Behind an HTTPS proxy, TLS cannot be inspected and those topics report "couldn't check".
- DNS answers come from Cloudflare's or Google's DNS over HTTPS, and routing data from RIPEstat, so those services see the hostname being scanned.

## Checks

`src/checks/<category>.mjs` holds one entry per spec page, keyed by slug:

```js
"theme-color": {
  auto: "full", // or "partial", or "manual"
  left: "What a person still has to look at", // unless "full"
  needs: "browser", // or "dns"; optional
  run(ctx, t) {
    return ctx.home.meta("theme-color")
      ? pass("Set")
      : t.missing("No theme-color meta tag");
  },
},
```

`t.missing()` turns absence into the right result for the topic's status. A page's `$` is the HTML the server sent; `dom` is the page after scripts ran. Use `dom` for what visitors experience and `$` for what crawlers read. Pass fetched URLs through `trouble()` or `probe()`, so that an unreachable one ends up as "couldn't check".

**Every spec page needs an entry**, even if it is only `manual`. `npm run coverage` shows the split, and CI fails when a page has none or a check has lost its page.

```bash
npm test
```

The `css-what` override in `package.json` is there because cheerio still resolves to a version with known advisories. Drop it once cheerio moves on.

## Running it as a public service

Not without more work. Plain requests refuse private addresses, but the browser follows whatever a page tells it to load, so scanning URLs from strangers needs an isolated network as well as rate limiting.
