// The possible answers a check can give. "unknown" is deliberately separate from
// "fail": a scan that could not look must never read as a verdict on the site.
export const RESULTS = ["fail", "warn", "unknown", "manual", "pass", "na"];

// Everything quoted from a scanned site is untrusted. Strip control characters
// (terminal escapes included) and bidi overrides before it goes anywhere.
const UNPRINTABLE = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu;
export const clean = (value, max = 300) => {
  const s = String(value).replace(UNPRINTABLE, " ").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

const make = (result) => (message, evidence) => ({
  result,
  message: clean(message),
  evidence: [evidence ?? []]
    .flat()
    .slice(0, 10)
    .map((e) => clean(e)),
  ...(Array.isArray(evidence) && evidence.length > 10
    ? { more: evidence.length - 10 }
    : {}),
});

export const pass = make("pass");
export const fail = make("fail");
export const warn = make("warn");
export const na = make("na");
export const manual = make("manual");
export const unknown = make("unknown");

/** What absence means is the specification's call, so it follows the topic's tier. */
export const missingFor = (status) =>
  ({ required: fail, recommended: warn, optional: na, avoid: pass })[status];

/**
 * Fail on errors, else warn on concerns, else pass. "unsure" holds what could
 * not be looked at: it is shown, but never makes the site look worse.
 */
export function verdict({ errors = [], concerns = [], unsure = [], ok }) {
  const all = [...errors, ...concerns, ...unsure];
  if (errors.length) return fail(all[0], all.slice(1));
  if (concerns.length) return warn(all[0], all.slice(1));
  if (unsure.length) return unknown(all[0], all.slice(1));
  return pass(ok);
}

/** Collect problems per page as "url: problem". */
export const perPage = (ctx, fn) =>
  ctx.pages.flatMap((p) =>
    [fn(p) ?? []].flat().map((problem) => `${p.url}: ${problem}`),
  );

/** Statuses that describe how the server treats this client, not the resource. */
const UNSURE = new Set([401, 403, 407, 408, 425, 429, 502, 503, 504]);

/** "broken", "unsure" (blocked, timed out, unreachable from here) or null. */
export const trouble = (res) =>
  res.status === 200
    ? null
    : !res.status || UNSURE.has(res.status)
      ? "unsure"
      : "broken";

export const answers = (url, res) =>
  res.status
    ? `${url} answers ${res.status}`
    : `${url} could not be reached: ${res.error}`;

/** Fetch URLs and sort them into errors and unsure. "judge" inspects good ones. */
export async function probe(ctx, urls, { limit = 8, judge, options } = {}) {
  const out = { errors: [], unsure: [] };
  await Promise.all(
    [...new Set(urls)].slice(0, limit).map(async (url) => {
      const res = await ctx.http.follow(url, options);
      const problem = trouble(res);
      if (problem === "broken") out.errors.push(answers(url, res));
      else if (problem) out.unsure.push(answers(url, res));
      else {
        const verdictOnBody = judge?.(res, url);
        if (verdictOnBody) out.errors.push(verdictOnBody);
      }
    }),
  );
  return out;
}

export const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Fetch a JSON document, telling "absent" apart from "present but broken". */
export async function json(ctx, path, options = {}) {
  const res = await (options.noFollow ? ctx.get : ctx.follow)(path, options);
  const type = res.headers["content-type"] ?? "";
  if (res.error) return { state: "unreachable", res, type };
  if (res.status !== 200 && trouble(res) === "unsure")
    return { state: "blocked", res, type };
  // Single-page apps answer every path with 200 and their HTML shell.
  if (res.status !== 200 || /text\/html/i.test(type))
    return { state: "absent", res, type };
  try {
    return { state: "ok", res, type, data: JSON.parse(res.text) };
  } catch {
    return { state: "invalid", res, type };
  }
}

/** The common shape of a "publish a JSON document at a fixed path" topic. */
export const jsonDocument =
  ({ path, contentType = /application\/(.+\+)?json/i, validate, absent }) =>
  async (ctx, t) => {
    const doc = await json(ctx, path);
    if (doc.state === "absent")
      return absent ? na(absent) : t.missing(`No ${path}`);
    if (doc.state === "blocked" || doc.state === "unreachable")
      return unknown(answers(path, doc.res));
    if (doc.state === "invalid")
      return fail(`${path} exists but is not valid JSON`);
    const errors = (await validate?.(doc.data, ctx, doc)) ?? [];
    const concerns = contentType.test(doc.type)
      ? []
      : [`${path} is served as "${doc.type || "no Content-Type"}"`];
    return verdict({ errors, concerns, ok: `${path} is present and valid` });
  };

export const isObject = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export const requireKeys = (data, keys) =>
  isObject(data)
    ? keys.filter((k) => data[k] === undefined).map((k) => `"${k}" is missing`)
    : ["the document is not a JSON object"];

/** A CSS or JS feature whose absence is not a fault, only an unused option. */
export const feature =
  (source, pattern, name, whenUnused = "nothing to check") =>
  (ctx) =>
    pattern.test(ctx[source])
      ? pass(`${name} is in use`)
      : na(`${name} was not found; ${whenUnused}`);

/** axe-core rules → outcome. */
export const axe =
  (rules, { ok, extra } = {}) =>
  (ctx) => {
    const a = ctx.browser.axe;
    if (!a.scanned.length)
      return unknown("axe-core could not run on any page", a.failed);
    const describe = (n) => `${n.url}: ${n.html}`;
    const hits = rules.flatMap((r) => a.violations.get(r) ?? []);
    const errors = extra?.(ctx) ?? [];
    if (hits.length || errors.length)
      return fail(
        hits.length
          ? hits
              .map((h) => `${h.help} (${count(h.nodes.length, "element")})`)
              .join("; ")
          : errors[0],
        [...errors, ...hits.flatMap((h) => h.nodes.map(describe))],
      );
    const unsure = rules.flatMap((r) => a.incomplete.get(r) ?? []);
    if (unsure.length)
      return manual(
        `axe-core could not decide on ${count(
          unsure.flatMap((u) => u.nodes).length,
          "element",
        )}: ${unsure.map((u) => u.help).join("; ")}`,
        unsure.flatMap((u) => u.nodes.map(describe)),
      );
    if (!rules.some((r) => a.passes.has(r)))
      return na("Nothing on the scanned pages for this rule to apply to");
    return pass(ok ?? `No violations on ${count(a.scanned.length, "page")}`);
  };
