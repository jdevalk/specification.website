import { trouble } from "./outcome.mjs";

/** Speculation rules named by a page's header: [{ url, text, res }]. */
export async function headerRules(ctx, page) {
  const out = [];
  for (const m of (page.headers["speculation-rules"] ?? "").matchAll(
    /"([^"]+)"/g,
  )) {
    const url = page.resolve(m[1]);
    if (!url) continue;
    const res = await ctx.http.follow(url);
    out.push({ url, res, text: trouble(res) ? "" : res.text });
  }
  return out;
}
