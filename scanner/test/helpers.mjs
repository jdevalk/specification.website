import assert from "node:assert/strict";
import { loadTopics } from "../src/spec.mjs";
import { fakeDns } from "./fixtures.mjs";

// RPKI asks RIPEstat, and tests stay off the network; network.test.mjs covers it.
export const topics = (await loadTopics()).filter((t) => t.slug !== "rpki");
export const options = {
  dnsClient: fakeDns({
    "AAAA 127.0.0.1": ["2001:db8::1"],
    "NS example.com": ["ns1.example.com."],
    "AAAA ns1.example.com": ["2001:db8::2"],
    caa: ['0 issue "letsencrypt.org"'],
  }),
  browserPath: process.env.SPEC_SCAN_BROWSER,
};

export const outcomes = (report) =>
  Object.fromEntries(report.results.map((r) => [r.slug, r]));

export function expect(report, table) {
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

export const noCrash = (report) =>
  assert.deepEqual(
    report.results
      .filter((r) => /check itself failed|browser failed/i.test(r.message))
      .map((r) => `${r.slug}: ${r.message}`),
    [],
  );
