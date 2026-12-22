import assert from "node:assert/strict";
import { test } from "node:test";
import { diff } from "../src/diff.mjs";
import { scan } from "../src/scan.mjs";
import { fakeDns, goodSite, serve } from "./fixtures.mjs";
import { expect, noCrash, options, topics } from "./helpers.mjs";

test("without a browser or DNS, dependent checks are unknown", async () => {
  const site = await serve(goodSite);
  try {
    const report = await scan(site.origin, topics, {
      browser: false,
      dnsClient: fakeDns({}, { dead: true }),
    });
    noCrash(report);
    expect(report, {
      unknown: "color-contrast cookie-consent caa-records dnssec ipv6",
      pass: "doctype title canonical-url",
    });
  } finally {
    await site.close();
  }
});

test("an error or challenge page is refused rather than graded", async () => {
  const site = await serve(() => ({
    "*": { status: 403, headers: { "content-type": "text/html" }, body: "no" },
  }));
  try {
    await assert.rejects(
      scan(site.origin, topics, { browser: false }),
      /answered 403/,
    );
  } finally {
    await site.close();
  }
});

test("a baseline shows regressions, and ignores what could not be checked", () => {
  const r = (slug, result) => ({
    slug,
    result,
    title: slug,
    status: "required",
    message: "",
  });
  const changes = diff(
    {
      results: [r("a", "pass"), r("b", "fail"), r("c", "pass"), r("d", "warn")],
    },
    {
      results: [
        r("a", "fail"),
        r("b", "pass"),
        r("c", "unknown"),
        r("d", "fail"),
      ],
    },
  );
  assert.deepEqual(
    changes.regressed.map((x) => x.slug),
    ["a", "d"],
  );
  assert.deepEqual(
    changes.fixed.map((x) => x.slug),
    ["b"],
  );
});

test("a client-rendered site is judged on what visitors see", async () => {
  const site = await serve(() => ({
    headers: { "content-type": "text/html; charset=utf-8" },
    "/app.js": {
      headers: { "content-type": "text/javascript" },
      body: `document.body.innerHTML = '<a href="#m">Skip</a><header><nav><a href="/privacy">Privacy</a> <a href="/about">About</a></nav></header><main id="m"><h1>App</h1><p>${"Rendered text. ".repeat(60)}</p><button class="b">Go</button></main><footer>f</footer>';`,
    },
    "*": {
      body: `<!doctype html><html lang="en"><head><title>App</title><style>.b{outline:none;position:relative;transition:all 2s}.b:focus::after{content:"";position:absolute;inset:-4px;border:3px solid red}</style><script defer src="/app.js"></script></head><body></body></html>`,
    },
  }));
  try {
    const report = await scan(site.origin, topics, options);
    noCrash(report);
    expect(report, {
      pass: "heading-hierarchy semantic-html skip-links privacy-policy focus-indicators internal-linking",
      fail: "server-side-rendering graceful-degradation soft-404",
    });
    // Links that only exist after scripts ran are followed too.
    assert.equal(report.crawled, 3);
  } finally {
    await site.close();
  }
});

test("a bot check with a status of 200 is not graded", async () => {
  const check = {
    headers: { "content-type": "text/html" },
    body: "<!doctype html><title>Just a moment...</title><p>Wait",
  };
  const all = await serve(() => ({ "*": check }));
  // The home page answers, but everything behind it is guarded.
  const inner = await serve((origin) => ({
    ...goodSite(origin),
    "/docs/": check,
    "/about/": check,
    "/privacy/": check,
  }));
  try {
    await assert.rejects(
      scan(all.origin, topics, { browser: false }),
      /bot check/,
    );
    const report = await scan(inner.origin, topics, { browser: false });
    assert.equal(report.crawled, 1);
    const title = report.results.find((r) => r.slug === "title");
    assert.equal(title.result, "pass", title.message);
  } finally {
    await all.close();
    await inner.close();
  }
});
