// What other services know about a site: which URLs it used to have, and how
// fast real visitors find it. Both are told the hostname, nothing else.
import { chooseSample } from "./collect.mjs";
import { trouble } from "./outcome.mjs";
import { robotsAllows } from "./parse.mjs";
import { riskyLink } from "./crawl.mjs";

const stamp = (years) =>
  new Date(Date.now() - years * 365.25 * 864e5)
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "");

/** Pages the Wayback Machine saw one to four years ago, and how they answer now. */
export async function oldUrls(ctx, agent, sample = 20) {
  const query = new URLSearchParams({
    url: ctx.host,
    matchType: "host",
    output: "json",
    fl: "original",
    collapse: "urlkey",
    from: stamp(4),
    to: stamp(1),
    limit: "3000",
  });
  query.append("filter", "statuscode:200");
  query.append("filter", "mimetype:text/html");
  const res = await ctx.http.get(
    `https://web.archive.org/cdx/search/cdx?${query}`,
  );
  if (res.status !== 200)
    return { error: "The Wayback Machine did not answer" };
  let rows;
  try {
    rows = JSON.parse(res.text || "[]").slice(1);
  } catch {
    return { error: "The Wayback Machine's answer could not be read" };
  }
  const urls = new Set();
  for (const [original] of rows) {
    if (!URL.canParse(original)) continue;
    const u = new URL(original);
    // Query strings, encoded junk and assets say little about page URLs.
    if (u.search || /%|\.(?!html?$|php$|aspx?$)\w{2,5}$/i.test(u.pathname))
      continue;
    const url = ctx.origin + u.pathname;
    if (robotsAllows(ctx.robots, agent, u.pathname) && !riskyLink(url))
      urls.add(url);
  }
  const checked = await Promise.all(
    chooseSample([...urls], sample).map(async (url) => {
      const now = await ctx.http.follow(url, { fresh: true });
      return {
        url,
        status: now.status,
        error: now.error,
        problem: trouble(now),
        end: now.url,
        hops: now.hops.map((h) => h.status),
      };
    }),
  );
  return { known: urls.size, checked };
}

/** 75th percentiles of real Chrome users, from the Chrome UX Report. */
export async function fieldData(ctx, key) {
  const res = await ctx.http.get(
    "https://chromeuxreport.googleapis.com/v1/records:queryRecord",
    {
      method: "POST",
      // In a header, so that the key can never end up in a report.
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ origin: ctx.origin }),
    },
  );
  if (res.status === 404) return { none: true };
  if (res.status !== 200)
    return {
      error: `The Chrome UX Report answered ${res.status || res.error}`,
    };
  try {
    const { metrics } = JSON.parse(res.text).record;
    const p75 = (name) => {
      const v = Number(metrics[name]?.percentiles?.p75);
      return Number.isFinite(v) ? v : null;
    };
    return {
      lcp: p75("largest_contentful_paint"),
      inp: p75("interaction_to_next_paint"),
      cls: p75("cumulative_layout_shift"),
    };
  } catch {
    return { error: "The Chrome UX Report's answer could not be read" };
  }
}
