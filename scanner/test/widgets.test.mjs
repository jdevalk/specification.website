// Two sites with the same parts: in one everything works, in the other each
// part is broken in the way real sites break it.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { scan } from "../src/scan.mjs";
import { serve } from "./fixtures.mjs";
import { broken, working } from "./widget-sites.mjs";
import { expect, noCrash, options, outcomes, topics } from "./helpers.mjs";

describe("widgets that work", () => {
  let site;
  let report;
  before(async () => {
    site = await serve(working);
    report = await scan(site.origin, topics, {
      ...options,
      history: { known: 0, checked: [] },
    });
  });
  after(() => site.close());

  test("pass", () => {
    noCrash(report);
    expect(report, {
      pass: `dialog-element popover-api inert-attribute keyboard-navigation html-lang color-contrast
        forced-colors reduced-motion css-state-selectors color-scheme focus-not-obscured hidden-until-found
        offline-support native-interactive-elements cookie-consent`,
    });
  });

  test("leave nothing over that the scanner has settled", () => {
    const got = outcomes(report);
    for (const slug of ["dialog-element", "keyboard-navigation", "html-lang"])
      assert.equal(got[slug].left, null, slug);
  });

  test("are tried without sending anything", () => {
    assert.deepEqual(
      site.requests.filter((r) => !/^(GET|HEAD) /.test(r)),
      [],
    );
  });
});

describe("widgets that do not work", () => {
  let site;
  let report;
  before(async () => {
    site = await serve(broken);
    report = await scan(site.origin, topics, {
      ...options,
      history: {
        known: 5,
        checked: ["a", "b", "c", "d"].map((p) => ({
          url: `https://example.com/${p}`,
          status: 404,
          problem: "broken",
          end: `https://example.com/${p}`,
          hops: [],
        })),
      },
    });
  });
  after(() => site.close());

  test("fail, each for its own reason", () => {
    noCrash(report);
    expect(report, {
      fail: `dialog-element inert-attribute keyboard-navigation html-lang color-contrast forced-colors
        reduced-motion css-state-selectors color-scheme focus-not-obscured cookie-consent stable-urls internal-linking`,
      warn: "offline-support native-interactive-elements",
    });
    const all = (slug) => {
      const r = outcomes(report)[slug];
      return [r.message, ...r.evidence].join("\n");
    };
    assert.match(all("dialog-element"), /focus does not enter/);
    assert.match(all("dialog-element"), /Escape does not close/);
    assert.match(all("keyboard-navigation"), /"Menu" opens with a mouse/);
    assert.match(all("color-contrast"), /dark mode/);
    assert.match(all("html-lang"), /reads like English/);
    assert.match(all("internal-linking"), /\/gone answers 404, linked from/);
    assert.match(all("internal-linking"), /\/alone is in the sitemap/);
    assert.match(all("cookie-consent"), /no equally direct way to refuse/);
  });
});
