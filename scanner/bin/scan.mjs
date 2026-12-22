#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { coverage } from "../src/checks/index.mjs";
import { diff } from "../src/diff.mjs";
import { coverageText, html, markdown, terminal } from "../src/report.mjs";
import { scan } from "../src/scan.mjs";
import { loadTopics } from "../src/spec.mjs";

const HELP = `Scan websites against The Website Specification.

  node bin/scan.mjs <url> [<url> …] [options]

  --sites <file>       Scan every URL in a file, one per line (# starts a comment)
  --pages <n>          Pages to examine closely per site (default 5)
  --crawl <n>          Pages to follow links through (default 60)
  --only <list>        Only these topics or categories, comma-separated
  --format <f>         text, json, md or html (default text)
  --out <dir>          Write <host>.json, .md and .html there as well
  --baseline <file>    Compare with an earlier JSON report of the same site
  --fail-on <level>    Exit with 1 on: required (default), recommended, regression, never
  --browser-path <p>   Chromium to use (default: Playwright's own)
  --no-browser         Skip the checks that need a browser
  --no-dns             Skip the DNS checks
  --no-outside         Do not ask the Internet Archive or Google about the site
  --timeout <ms>       Per request (default 15000)
  --verbose            Also print passes and what to check by hand
  --coverage           Show how much of the specification is automated, and stop

Set CRUX_API_KEY to include Core Web Vitals of real visitors.

Exit codes: 0 fine, 1 problems found (see --fail-on), 2 a site could not be scanned.
`;

function usage(message) {
  console.error(`${message}\n\n${HELP}`);
  process.exit(2);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      sites: { type: "string" },
      pages: { type: "string", default: "5" },
      crawl: { type: "string", default: "60" },
      only: { type: "string" },
      format: { type: "string", default: "text" },
      out: { type: "string" },
      baseline: { type: "string" },
      "fail-on": { type: "string", default: "required" },
      "browser-path": { type: "string" },
      "no-browser": { type: "boolean" },
      "no-dns": { type: "boolean" },
      "no-outside": { type: "boolean" },
      timeout: { type: "string", default: "15000" },
      verbose: { type: "boolean" },
      coverage: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (e) {
  usage(e.message);
}
const { values: o, positionals } = args;
if (o.help) {
  console.log(HELP);
  process.exit(0);
}

let topics = await loadTopics();
if (o.coverage) {
  const c = coverage(topics);
  console.log(coverageText(c, topics.length));
  process.exit(c.undecided.length || c.stale.length ? 1 : 0);
}

const pages = Number(o.pages);
const timeout = Number(o.timeout);
if (!Number.isInteger(pages) || pages < 1 || pages > 50)
  usage("--pages must be a number from 1 to 50");
const crawl = Number(o.crawl);
if (!Number.isInteger(crawl) || crawl < 1 || crawl > 5000)
  usage("--crawl must be a number from 1 to 5000");
if (!(timeout > 0)) usage("--timeout must be a number of milliseconds");
if (!["text", "json", "md", "html"].includes(o.format))
  usage(`Unknown format: ${o.format}`);
if (!["required", "recommended", "regression", "never"].includes(o["fail-on"]))
  usage(`Unknown --fail-on level: ${o["fail-on"]}`);
if (o["fail-on"] === "regression" && !o.baseline)
  usage("--fail-on regression needs --baseline");

if (o.only) {
  const wanted = o.only.split(",").map((s) => s.trim());
  const wrong = wanted.filter(
    (w) => !topics.some((t) => t.slug === w || t.category === w),
  );
  if (wrong.length) usage(`Not a topic or category: ${wrong.join(", ")}`);
  topics = topics.filter(
    (t) => wanted.includes(t.slug) || wanted.includes(t.category),
  );
}

const sites = [...positionals];
if (o.sites)
  sites.push(
    ...(await readFile(o.sites, "utf8"))
      .split(/\r?\n/)
      .map((l) => l.replace(/(^|\s)#.*/, "").trim())
      .filter(Boolean),
  );
if (!sites.length) usage("No site given.");
if (o.baseline && sites.length > 1) usage("--baseline compares a single site");
const baseline = o.baseline && JSON.parse(await readFile(o.baseline, "utf8"));

let exit = 0;
const reports = [];
// One site at a time: parallel scans would compete for CPU and skew the timings.
for (const site of sites) {
  let report;
  try {
    report = await scan(site, topics, {
      pages,
      crawl,
      timeout,
      outside: !o["no-outside"],
      cruxKey: process.env.CRUX_API_KEY,
      browser: !o["no-browser"],
      browserPath: o["browser-path"] ?? process.env.SPEC_SCAN_BROWSER,
      dns: !o["no-dns"],
    });
  } catch (e) {
    console.error(`${site}: ${e.message}`);
    exit = 2;
    continue;
  }
  if (baseline) report.diff = diff(baseline, report);
  reports.push(report);

  const level = o["fail-on"];
  const failed =
    level === "regression"
      ? report.diff.regressed.length
      : level !== "never" &&
        report.results.some(
          (r) =>
            r.result === "fail" &&
            (r.status === "required" ||
              (level === "recommended" && r.status !== "optional")),
        );
  if (failed) exit = Math.max(exit, 1);

  if (o.out) {
    const url = new URL(report.url);
    const name = (url.host + url.pathname)
      .replace(/[^a-z\d.-]+/gi, "-")
      .replace(/^[.-]+|-+$/g, "");
    await mkdir(o.out, { recursive: true });
    await Promise.all([
      writeFile(
        join(o.out, `${name}.json`),
        `${JSON.stringify(report, null, 2)}\n`,
      ),
      writeFile(join(o.out, `${name}.md`), markdown(report)),
      writeFile(join(o.out, `${name}.html`), html(report)),
    ]);
  }
  if (o.format === "text")
    console.log(
      terminal(report, {
        colour: process.stdout.isTTY && !process.env.NO_COLOR,
        verbose: o.verbose,
      }),
    );
  if (o.format === "md") console.log(markdown(report));
  if (o.format === "html") console.log(html(report));
}
// Always an array, so consumers need not care how many sites were given.
if (o.format === "json") console.log(JSON.stringify(reports, null, 2));
process.exitCode = exit;
