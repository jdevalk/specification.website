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

Each report also counts what is left to check by hand **on this site**. A topic only appears there when it applies and the scanner could not settle it, so the count differs per site.

There is no overall score on purpose. One number would hide how much was never checked.

## What it does to a site

- It follows links through up to 60 pages (`--crawl`) for broken links, redirects, titles and the like, and examines five of them closely (`--pages`), several in a real browser. It obeys `robots.txt`, skips links that look like actions (log out, delete, add to basket), and stops when the site starts refusing it.
- In the browser it opens menus, dialogs, tabs and pop-ups, and refuses cookies when a banner offers that. Anything other than a GET or HEAD request that a click triggers is blocked. It never submits a form.
- If the site advertises an MCP or A2A endpoint, it sends the few POST messages needed to see whether it answers: a handshake, the list of tools, and a request for a task that does not exist. It never calls a tool. An advertised NLWeb endpoint gets one question.

## Who else hears about it

DNS answers come from Cloudflare's or Google's DNS over HTTPS and routing data from RIPEstat. Old URLs come from the Internet Archive, and app association files are compared with the copies Apple and Google hold. All of them see the hostname. `--no-outside` skips the Internet Archive and the Chrome UX Report, `--no-dns` the DNS checks.

Set `CRUX_API_KEY` to a [Chrome UX Report API](https://developer.chrome.com/docs/crux/api) key to judge Core Web Vitals on real visitors. Without it they come from one lab load, which is a hint and not a verdict.

## Limits

- Only public pages are seen; nothing behind a login.
- A site that shows bots a challenge page is refused, not graded.
- Behind an HTTPS proxy, TLS cannot be inspected and those topics report "couldn't check".
- Chrome does not tell automated browsers whether a page can use the back/forward cache, so only the known blockers are checked.

## Checks

`src/checks/<category>.mjs` holds one entry per spec page, keyed by slug:

```js
"theme-color": {
  auto: "full", // or "partial", or "manual"
  left: "What a person still has to look at", // unless "full"
  needs: "browser", // or "dns"; optional
  unless: noForm, // a reason why the topic does not apply here; optional
  run(ctx, t) {
    return ctx.home.meta("theme-color")
      ? pass("Set")
      : t.missing("No theme-color meta tag");
  },
},
```

`t.missing()` turns absence into the right result for the topic's status. A page's `$` is the HTML the server sent; `dom` is the page after scripts ran. Use `dom` for what visitors experience and `$` for what crawlers read. `ctx.crawl` has the pages that were only fetched, `ctx.browser` what the browser saw. Pass fetched URLs through `trouble()` or `probe()`, so that an unreachable one ends up as "couldn't check".

`left` is the default reminder. When a run settles the matter, return `leaving(outcome, null)`; when something specific remains, `leaving(outcome, "what")`. Only promise to settle what the check really looks at. Advice that is no gap in the check goes in `note`.

New widget, display-mode or endpoint checks need a test on a site that gets it right **and** one that gets it wrong: a false alarm costs more trust than a missed problem.

**Every spec page needs an entry**, even if it is only `manual`. `npm run coverage` shows the split, and CI fails when a page has none or a check has lost its page.

```bash
npm test
```

The `css-what` override in `package.json` is there because cheerio still resolves to a version with known advisories. Drop it once cheerio moves on.

## Running it as a public service

Not without more work. Plain requests refuse private addresses, but the browser follows whatever a page tells it to load, so scanning URLs from strangers needs an isolated network as well as rate limiting.
