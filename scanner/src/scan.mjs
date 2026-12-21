import { checks } from "./checks/index.mjs";
import { collect } from "./collect.mjs";
import { RESULTS, clean, manual, missingFor, unknown } from "./outcome.mjs";

async function evaluate(topic, check, ctx) {
  if (!check) return manual("The scanner has no check for this topic yet");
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
    return await check.run(ctx, { topic, missing: missingFor(topic.status) });
  } catch (e) {
    // A crash in a check is the scanner's problem and must not count against the site.
    return unknown(`The check itself failed: ${e.message}`);
  }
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
          ...(check?.auto === "partial" && outcome.result !== "na"
            ? { left: check.left }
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
