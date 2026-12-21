/** What changed since an earlier JSON report of the same site. */
export function diff(before, after) {
  const old = new Map(before.results.map((r) => [r.slug, r]));
  const bad = (r) => r.result === "fail" || r.result === "warn";
  const out = { regressed: [], fixed: [] };
  for (const now of after.results) {
    const was = old.get(now.slug);
    // "unknown" on either side is no evidence of change.
    if (!was || was.result === "unknown" || now.result === "unknown") continue;
    const entry = {
      slug: now.slug,
      title: now.title,
      status: now.status,
      from: was.result,
      to: now.result,
      message: now.message,
    };
    if (
      (bad(now) && !bad(was)) ||
      (now.result === "fail" && was.result === "warn")
    )
      out.regressed.push(entry);
    else if (
      (bad(was) && !bad(now)) ||
      (was.result === "fail" && now.result === "warn")
    )
      out.fixed.push(entry);
  }
  return out;
}
