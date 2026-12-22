import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { html, markdown, terminal } from "../src/report.mjs";
import { scan } from "../src/scan.mjs";
import { badSite, serve } from "./fixtures.mjs";
import { expect, noCrash, options, topics } from "./helpers.mjs";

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
