import { RESULTS, count } from "./outcome.mjs";

const TIERS = ["required", "recommended", "optional", "avoid"];
const LABEL = {
  fail: "Fail",
  warn: "Improve",
  unknown: "Couldn't check",
  manual: "Check by hand",
  pass: "Pass",
  na: "Not applicable",
};

const sorted = (results) =>
  results.toSorted(
    (a, b) =>
      RESULTS.indexOf(a.result) - RESULTS.indexOf(b.result) ||
      TIERS.indexOf(a.status) - TIERS.indexOf(b.status) ||
      a.slug.localeCompare(b.slug),
  );

const headline = ({ summary }) =>
  RESULTS.filter((r) => summary.all[r])
    .map((r) => `${summary.all[r]} ${LABEL[r].toLowerCase()}`)
    .join(", ");

const byHand = (report) =>
  report.leftForYou
    ? `${count(report.leftForYou, "thing")} left to check by hand on this site`
    : "Nothing left to check by hand";

const scale = (report) =>
  `${count(report.pages.length, "page")} examined, ${report.crawled} crawled, ${report.requests} requests, ${report.seconds} s`;

const evidenceOf = (r) => [
  ...r.evidence,
  ...(r.more ? [`…and ${r.more} more`] : []),
];

export function terminal(report, { colour = false, verbose = false } = {}) {
  const paint = (code, s) => (colour ? `\u001b[${code}m${s}\u001b[0m` : s);
  const codes = {
    fail: 31,
    warn: 33,
    unknown: 35,
    manual: 36,
    pass: 32,
    na: 90,
  };
  // "manual" results are in the by-hand list at the end.
  const show = verbose
    ? RESULTS.filter((r) => r !== "manual")
    : ["fail", "warn", "unknown"];
  const lines = [
    "",
    paint(1, report.url),
    headline(report),
    byHand(report),
    scale(report),
  ];
  for (const result of show) {
    const group = sorted(report.results).filter((r) => r.result === result);
    if (!group.length) continue;
    lines.push(
      "",
      paint(`1;${codes[result]}`, `${LABEL[result]} (${group.length})`),
    );
    for (const r of group) {
      lines.push(`  ${r.slug} ${paint(90, `[${r.status}]`)} ${r.message}`);
      if (result !== "pass" && result !== "na")
        for (const e of evidenceOf(r).slice(0, verbose ? 11 : 3))
          lines.push(paint(90, `      ${e}`));
    }
  }
  const left = sorted(report.results).filter((r) => r.left);
  if (verbose && left.length) {
    lines.push("", paint("1;36", `Left to check by hand (${left.length})`));
    for (const r of left) lines.push(`  ${r.slug}: ${r.left}`);
  }
  if (report.diff) lines.push("", ...diffLines(report.diff));
  if (!verbose)
    lines.push(
      "",
      paint(
        90,
        "Use --verbose for passes and what is left to check by hand, or --format html for a full report.",
      ),
    );
  return `${lines.join("\n")}\n`;
}

const diffLines = (d) => [
  `Since the baseline: ${d.regressed.length} worse, ${d.fixed.length} better`,
  ...d.regressed.map(
    (r) => `  worse:  ${r.slug} ${r.from} → ${r.to}: ${r.message}`,
  ),
  ...d.fixed.map((r) => `  better: ${r.slug} ${r.from} → ${r.to}`),
];

// Evidence comes from the scanned site, so nothing in it may act as markup.
const md = (s) =>
  String(s).replace(/[\\`*_{}[\]<>()#|~!@&]/g, (c) => `&#${c.charCodeAt(0)};`);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const href = (u) => (/^https?:\/\//i.test(u) ? esc(u) : "#");

export function markdown(report) {
  const lines = [
    `# Website Specification scan: ${md(report.url)}`,
    "",
    `${headline(report)}. ${byHand(report)}.`,
    "",
    `Scanned ${report.scannedAt}: ${scale(report)}.`,
    "",
    `| Tier | ${RESULTS.map((r) => LABEL[r]).join(" | ")} |`,
    `| --- | ${RESULTS.map(() => "---:").join(" | ")} |`,
    ...TIERS.filter((t) => report.summary[t]).map(
      (t) =>
        `| ${t} | ${RESULTS.map((r) => report.summary[t][r]).join(" | ")} |`,
    ),
  ];
  if (report.diff)
    lines.push(
      "",
      "## Changes",
      "",
      ...diffLines(report.diff).map((l) => `- ${md(l.trim())}`),
    );
  for (const result of ["fail", "warn", "unknown"]) {
    const group = sorted(report.results).filter((r) => r.result === result);
    if (!group.length) continue;
    lines.push("", `## ${LABEL[result]} (${group.length})`, "");
    for (const r of group) {
      lines.push(
        `- **[${md(r.title)}](${r.url})** (${r.status}): ${md(r.message)}`,
      );
      for (const e of evidenceOf(r)) lines.push(`  - ${md(e)}`);
    }
  }
  const left = sorted(report.results).filter((r) => r.left);
  if (left.length) {
    lines.push("", `## Left to check by hand (${left.length})`, "");
    for (const r of left)
      lines.push(
        `- **[${md(r.title)}](${r.url})** (${r.status}): ${md(r.left)}`,
      );
  }
  return `${lines.join("\n")}\n`;
}

export function html(report) {
  const item = (r) => `<li class="${r.result}">
<h3><a href="${href(r.url)}">${esc(r.title)}</a> <span>${r.status}</span></h3>
<p>${esc(r.message)}</p>
${
  r.evidence.length
    ? `<ul class="evidence">${evidenceOf(r)
        .map((e) => `<li>${esc(e)}</li>`)
        .join("")}</ul>`
    : ""
}
${r.left && r.left !== r.message ? `<p class="left">Still to check by hand: ${esc(r.left)}</p>` : ""}
${r.note ? `<p class="left">Good to know: ${esc(r.note)}</p>` : ""}
</li>`;
  const section = (result) => {
    const group = sorted(report.results).filter((r) => r.result === result);
    if (!group.length) return "";
    const open = result === "fail" || result === "warn" ? " open" : "";
    return `<details${open}><summary><h2>${LABEL[result]} (${group.length})</h2></summary><ul class="results">${group.map(item).join("\n")}</ul></details>`;
  };
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Website Specification scan: ${esc(report.url)}</title>
<style>
:root { color-scheme: light dark; font: 1rem/1.5 system-ui, sans-serif; }
body { max-width: 60rem; margin: 0 auto; padding: 1.5rem; }
h1 { font-size: 1.5rem; overflow-wrap: anywhere; }
h2 { display: inline; font-size: 1.2rem; }
h3 { font-size: 1rem; margin: 0; }
h3 span { font-weight: 400; opacity: .75; }
p { margin: .25rem 0; overflow-wrap: anywhere; }
table { border-collapse: collapse; }
th, td { padding: .35rem .75rem; border-bottom: 1px solid color-mix(in srgb, currentColor 25%, transparent); text-align: right; }
th:first-child { text-align: left; }
.scroll { overflow-x: auto; }
summary { cursor: pointer; padding: .75rem 0; }
.results { list-style: none; padding: 0; margin: 0; }
.results > li { border-left: 4px solid gray; padding: .5rem 1rem; margin: 0 0 .75rem; }
.results > .fail { border-color: light-dark(#b3261e, #ff8a80); }
.results > .warn { border-color: light-dark(#9a6700, #f2c14e); }
.results > .pass { border-color: light-dark(#1a7f37, #6fdd8b); }
.evidence { font-size: .875rem; overflow-wrap: anywhere; }
.left { font-size: .875rem; }
</style>
</head>
<body>
<main>
<h1>${esc(report.url)}</h1>
<p>${esc(headline(report))}. <strong>${byHand(report)}.</strong></p>
<p>Scanned ${esc(report.scannedAt)}: ${scale(report)}.</p>
<div class="scroll" tabindex="0" role="region" aria-label="Results per tier"><table>
<thead><tr><th scope="col">Tier</th>${RESULTS.map((r) => `<th scope="col">${esc(LABEL[r])}</th>`).join("")}</tr></thead>
<tbody>${TIERS.filter((t) => report.summary[t])
    .map(
      (t) =>
        `<tr><th scope="row">${t}</th>${RESULTS.map((r) => `<td>${report.summary[t][r]}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody>
</table></div>
${
  report.diff
    ? `<h2>Changes</h2><ul>${diffLines(report.diff)
        .map((l) => `<li>${esc(l.trim())}</li>`)
        .join("")}</ul>`
    : ""
}
${RESULTS.map(section).join("\n")}
<details><summary><h2>Pages examined (${report.pages.length})</h2></summary><ul>${report.pages.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></details>
</main>
</body>
</html>
`;
}

export function coverageText(c, total) {
  const share = (n) => `${n} (${Math.round((n / total) * 100)}%)`;
  return [
    `${total} topics in the specification`,
    `  settled by the scanner:            ${share(c.full.length)}`,
    `  partly; the report says what is left: ${share(c.partial.length)}`,
    `  by hand only:                      ${share(c.manual.length)}`,
    ...c.manual.map((t) => `      ${t.slug}`),
    ...(c.undecided.length
      ? [`  no decision yet: ${c.undecided.map((t) => t.slug).join(", ")}`]
      : []),
    ...(c.stale.length
      ? [`  checks without a topic: ${c.stale.join(", ")}`]
      : []),
    "",
  ].join("\n");
}
