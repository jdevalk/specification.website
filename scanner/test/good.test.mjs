import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { diff } from "../src/diff.mjs";
import { scan } from "../src/scan.mjs";
import { goodSite, serve } from "./fixtures.mjs";
import { expect, noCrash, options, topics } from "./helpers.mjs";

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
        subresource-integrity captions-and-transcripts data-tables form-errors fetch-metadata`,
      warn: "speculation-rules trusted-types pwa-manifest",
      manual: "monitoring-uptime",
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
