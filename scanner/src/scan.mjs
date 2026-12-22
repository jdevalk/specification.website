import { checks } from "./checks/index.mjs";
import { collect } from "./collect.mjs";
import {
  RESULTS,
  clean,
  leaving,
  manual,
  missingFor,
  na,
  unknown,
} from "./outcome.mjs";

async function evaluate(topic, check, ctx) {
  if (!check) return manual("The scanner has no check for this topic yet");
  // Reminders about forms or accounts are noise on a site that has neither.
  const irrelevant = check.unless?.(ctx);
  if (irrelevant) return na(irrelevant);
  if (check.auto === "manual") return manual(check.left);
  if (check.needs === "browser" && (!ctx.browser || ctx.browser.error))
    return unknown(
      ctx.browser?.error
        ? `The browser failed: ${ctx.browser.error}`
        : "Needs a browser; run without --no-browser",
    );
  if (check.needs === "dns" && !ctx.dns)
    return unknown(
      ctx.isLocal ? "No public DNS for a local site" : "DNS checks are off",
    );
  try {
    // Nothing is left to look at when the thing itself is missing.
    const missing = (message, evidence) =>
      leaving(missingFor(topic.status)(message, evidence));
    return await check.run(ctx, { topic, missing });
  } catch (e) {
    // A crash in a check is the scanner's problem and must not count against the site.
    return unknown(`The check itself failed: ${e.message}`);
  }
}

/** What a person still has to do for this topic on this site, or null. */
function leftOver(check, outcome) {
  if (outcome.result === "na" || outcome.result === "unknown") return null;
  if (outcome.left !== undefined) return outcome.left;
  if (check?.auto === "partial" || check?.auto === "manual") return check.left;
  return outcome.result === "manual" ? outcome.message : null;
}

/** Scan one site against the given topics. */
export async function scan(input, topics, options = {}) {
  const started = Date.now();
  const ctx = await collect(input, options);
  try {
    const results = await Promise.all(
      topics.map(async (topic) => {
        const check = checks[topic.slug];
        const outcome = await evaluate(topic, check, ctx);
        return {
          slug: topic.slug,
          category: topic.category,
          title: topic.title,
          status: topic.status,
          url: topic.url,
          coverage: check?.auto ?? "none",
          ...outcome,
          left: leftOver(check, outcome),
          ...(check?.note && outcome.result !== "na"
            ? { note: check.note }
            : {}),
        };
      }),
    );
    return {
      target: ctx.target,
      url: clean(ctx.home.url),
      scannedAt: new Date(started).toISOString(),
      seconds: Math.round((Date.now() - started) / 1000),
      requests: ctx.http.requests,
      pages: ctx.pages.map((p) => clean(p.url)),
      crawled: ctx.crawl.pages.length,
      leftForYou: results.filter((r) => r.left).length,
      browser: ctx.browser ? (ctx.browser.error ?? "ok") : "off",
      summary: summarise(results),
      results,
    };
  } finally {
    await ctx.http.close();
  }
}

export function summarise(results) {
  const empty = () => Object.fromEntries(RESULTS.map((r) => [r, 0]));
  const out = { all: empty() };
  for (const r of results) {
    out.all[r.result]++;
    (out[r.status] ??= empty())[r.result]++;
  }
  return out;
}
