import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { html, markdown, terminal } from "../src/report.mjs";
import { diff } from "../src/diff.mjs";
import { scan } from "../src/scan.mjs";
import { loadTopics } from "../src/spec.mjs";
import { badSite, fakeDns, goodSite, serve } from "./fixtures.mjs";

// RPKI asks RIPEstat, and tests stay off the network; network.test.mjs covers it.
const topics = (await loadTopics()).filter((t) => t.slug !== "rpki");
const options = {
  dnsClient: fakeDns({
    "AAAA 127.0.0.1": ["2001:db8::1"],
    "NS example.com": ["ns1.example.com."],
    "AAAA ns1.example.com": ["2001:db8::2"],
    caa: ['0 issue "letsencrypt.org"'],
  }),
  browserPath: process.env.SPEC_SCAN_BROWSER,
};

const outcomes = (report) =>
  Object.fromEntries(report.results.map((r) => [r.slug, r]));

function expect(report, table) {
  const got = outcomes(report);
  const wrong = Object.entries(table).flatMap(([result, slugs]) =>
    slugs
      .trim()
      .split(/\s+/)
      .filter((s) => got[s]?.result !== result)
      .map(
        (s) =>
          `${s}: expected ${result}, got ${got[s]?.result} — ${got[s]?.message} ${got[s]?.evidence}`,
      ),
  );
  assert.deepEqual(wrong, []);
}

const noCrash = (report) =>
  assert.deepEqual(
    report.results
      .filter((r) => /check itself failed|browser failed/i.test(r.message))
      .map((r) => `${r.slug}: ${r.message}`),
    [],
  );

describe("a well-made site", () => {
  let site;
  let report;
  before(async () => {
    site = await serve(goodSite);
    report = await scan(site.origin, topics, options);
  });
  after(() => site.close());

  test("has no failures and crashes no check", () => {
    noCrash(report);
    assert.deepEqual(
      report.results
        .filter((r) => r.result === "fail")
        .map((r) => `${r.slug}: ${r.message} ${r.evidence}`),
      [],
    );
  });

  test("passes what it implements, and is not marked down for the rest", () => {
    expect(report, {
      pass: `doctype html-lang meta-charset meta-viewport title meta-description canonical-url
        open-graph favicons color-scheme theme-color heading-hierarchy robots-txt xml-sitemaps soft-404
        structured-data internal-linking server-side-rendering error-pages graceful-degradation
        skip-links semantic-html image-alt-text keyboard-navigation focus-indicators color-contrast
        content-security-policy frame-ancestors x-content-type-options referrer-policy permissions-policy
        security-txt x-xss-protection cookie-attributes cookie-consent caa-records dnssec ipv6
        compression conditional-requests cache-control image-optimization vary bfcache
        llms-txt link-headers content-signals tdmrep markdown-source-endpoints agent-skills-discovery
        robots-for-ai-crawlers privacy-policy well-known-overview avoid-auto-geo-redirects`,
      na: `a2a-agent-cards nodeinfo webfinger hreflang dane for-sale-dns webmcp hsts mixed-content
        subresource-integrity captions-and-transcripts data-tables`,
      warn: "speculation-rules trusted-types pwa-manifest",
      manual: "form-errors monitoring-uptime",
    });
  });

  test("is only read, never written to", () => {
    assert.deepEqual(
      site.requests.filter((r) => !/^(GET|HEAD) /.test(r)),
      [],
    );
    assert.ok(report.requests < 250, `${report.requests} requests`);
  });

  test("scanning it again shows no change", async () => {
    const again = await scan(site.origin, topics, options);
    assert.deepEqual(diff(report, again), { regressed: [], fixed: [] });
  });
});

describe("a badly made site", () => {
  let site;
  let report;
  before(async () => {
    site = await serve(badSite);
    report = await scan(site.origin, topics, options);
  });
  after(() => site.close());

  test("fails for what is wrong", () => {
    noCrash(report);
    expect(report, {
      fail: `doctype html-lang meta-charset meta-viewport title heading-hierarchy robots-txt soft-404
        error-pages structured-data skip-links semantic-html image-alt-text empty-links-buttons form-labels
        link-text color-contrast content-security-policy frame-ancestors x-content-type-options
        x-xss-protection cookie-attributes cookie-consent security-txt content-signals bfcache
        cache-control image-optimization well-known-overview a2a-agent-cards privacy-policy`,
      warn: "meta-description script-loading native-interactive-elements mobile-form-inputs llms-txt",
    });
  });

  test("an HTML answer to everything is not mistaken for well-known files", () => {
    expect(report, {
      na: "nodeinfo webauthn traffic-advice assetlinks-json change-password agentic-commerce-protocol okf-bundle",
    });
  });

  test("a blocked resource is unknown, not a verdict", () => {
    expect(report, { unknown: "gpc-json" });
  });

  test("hostile content cannot act in any report", () => {
    const page = html(report);
    assert.doesNotMatch(page, /<img|<script|javascript:alert\(1\)"/);
    const md = markdown(report);
    assert.doesNotMatch(md, /<img|\]\(javascript/);
    const plain = terminal(report, { verbose: true });
    assert.ok(!plain.includes("\u001b") && !plain.includes("\u202e"));
    assert.doesNotMatch(JSON.stringify(report), /\\u001b|\u202e/);
  });
});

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
      body: `document.body.innerHTML = '<a href="#m">Skip</a><header><nav><a href="/privacy">Privacy</a></nav></header><main id="m"><h1>App</h1><p>${"Rendered text. ".repeat(60)}</p><button class="b">Go</button></main><footer>f</footer>';`,
    },
    "*": {
      body: `<!doctype html><html lang="en"><head><title>App</title><style>.b{outline:none;position:relative;transition:all 2s}.b:focus::after{content:"";position:absolute;inset:-4px;border:3px solid red}</style><script defer src="/app.js"></script></head><body></body></html>`,
    },
  }));
  try {
    const report = await scan(site.origin, topics, options);
    noCrash(report);
    expect(report, {
      pass: "heading-hierarchy semantic-html skip-links privacy-policy focus-indicators",
      fail: "server-side-rendering graceful-degradation soft-404",
    });
  } finally {
    await site.close();
  }
});
