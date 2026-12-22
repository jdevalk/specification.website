import { TRACKING_COOKIE, cookielessIn, trackersIn } from "../trackers.mjs";
import {
  answers,
  count,
  fail,
  feature,
  leaving,
  noForm,
  manual,
  na,
  pass,
  perPage,
  trouble,
  verdict,
  warn,
} from "../outcome.mjs";

/** Every URL the site is known to load: from markup, and from a real page view. */
const loaded = (ctx) => [
  ...(ctx.browser?.requests ?? []).map((r) => r.url),
  ...ctx.pages.flatMap((p) =>
    p
      .dom("script[src],iframe[src],img[src]")
      .toArray()
      .map((el) => p.resolve(el.attribs.src))
      .filter(Boolean),
  ),
];

const POLICY =
  /privacy|datenschutz|privacidad|confidentialit|privacidade|privatliv|personvern|integritet|tietosuoja|prywatno|gizlilik|adatv[ée]del|soukrom|プライバシー|隐私|隱私|개인정보/i;

export default {
  "analytics-privacy": {
    auto: "partial",
    left: "Check how the analytics tool is configured and where it stores data.",
    run(ctx) {
      const trackers = trackersIn(loaded(ctx));
      if (trackers.length)
        return warn(`Third-party tracking loads: ${trackers.join(", ")}`);
      const good = cookielessIn(loaded(ctx));
      return good.length
        ? pass(`Cookieless analytics: ${good.join(", ")}`)
        : na("No known analytics found; server-side analytics cannot be seen");
    },
  },
  "cookie-consent": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { cookies, facts, consent } = ctx.browser;
      const tracking = cookies.filter((c) => TRACKING_COOKIE.test(c.name));
      const third = cookies.filter(
        (c) => !c.firstParty && !tracking.includes(c),
      );
      const storage = facts.storage.filter((k) => TRACKING_COOKIE.test(k));
      const errors = [];
      const concerns = [];
      if (tracking.length || storage.length)
        errors.push(
          "Tracking identifiers are stored before the visitor has chosen anything",
          ...tracking.map((c) => `cookie ${c.name} (${c.domain})`),
          ...storage.map((k) => `localStorage ${k}`),
        );
      if (consent?.banner && !consent.refuse)
        errors.push(
          `The cookie banner offers "${consent.accept}", but no equally direct way to refuse was found`,
        );
      if (consent?.refuse) {
        const still = [...consent.trackers, ...consent.cookies];
        if (still.length)
          errors.push(
            `Tracking goes on after "${consent.refuse}": ${still.join(", ")}`,
          );
        if (consent.asksAgain)
          concerns.push(
            `The banner is back on the next page after "${consent.refuse}"`,
          );
      }
      if (third.length)
        concerns.push(
          "Third-party cookies are set before any choice",
          ...third.map((c) => `${c.name} (${c.domain})`),
        );
      if (errors.length || concerns.length)
        return leaving(verdict({ errors, concerns }));
      const kept = [
        ...cookies.map((c) => `cookie ${c.name}`),
        ...facts.storage.map((k) => `localStorage ${k}`),
      ];
      if (kept.length)
        return manual(
          "Something is stored before any choice; confirm it is strictly necessary",
          kept,
        );
      return pass(
        consent?.refuse
          ? `Nothing is stored on a first visit, and "${consent.refuse}" is honoured`
          : "Nothing is stored on a first visit",
      );
    },
  },
  "data-minimization": {
    auto: "manual",
    unless: noForm,
    left: "Review what each form asks for, what is kept, and for how long. None of that is visible from outside.",
  },
  "global-privacy-control": {
    auto: "partial",
    left: "Confirm that server-side selling or sharing stops too.",
    needs: "browser",
    run(ctx) {
      const before = trackersIn(ctx.browser.requests.map((r) => r.url));
      if (!before.length)
        return na("No known advertising or tracking requests to switch off");
      const after = trackersIn(ctx.browser.gpc.requests);
      return after.length
        ? fail(`Still loads with Sec-GPC: 1: ${after.join(", ")}`)
        : pass(`${before.join(", ")} no longer load with Sec-GPC: 1`);
    },
  },
  "privacy-policy": {
    auto: "partial",
    left: "Read it: does it match what the site does?",
    async run(ctx, t) {
      const find = (p) =>
        p.rel("privacy-policy")[0]?.href ??
        p.resolve(
          p
            .dom("a[href]")
            .toArray()
            .find(
              (el) =>
                /\bprivacy-policy\b/.test(el.attribs.rel ?? "") ||
                POLICY.test(
                  `${p.dom(el).text().slice(0, 100)} ${safePath(p.resolve(el.attribs.href))}`,
                ),
            )?.attribs.href,
        );
      const without = perPage(ctx, (p) =>
        find(p) ? null : "no privacy policy link",
      );
      if (without.length === ctx.pages.length) {
        const legal = ctx.home
          .dom("a[href]")
          .toArray()
          .find((el) =>
            /^(legal|policies|terms|imprint|impressum|disclaimer)\b/i.test(
              ctx.home.dom(el).text().trim(),
            ),
          );
        if (legal)
          return manual(
            "No link that mentions privacy; check whether the policy sits behind this one",
            ctx.home.resolve(legal.attribs.href),
          );
        return t.missing("No privacy policy link on any scanned page");
      }
      const url = ctx.pages.map(find).find(Boolean);
      const res = await ctx.http.follow(url);
      const problem = trouble(res);
      return verdict({
        errors: problem === "broken" ? [answers(url, res)] : [],
        concerns: without,
        unsure:
          problem === "unsure" ? [`Linked, but ${answers(url, res)}`] : [],
        ok: `Linked from every page: ${url}`,
      });
    },
  },
  "storage-access-api": {
    auto: "partial",
    left: "Test the embedded flow in Safari and Firefox.",
    run: feature(
      "js",
      /requestStorageAccess|hasStorageAccess/,
      "The Storage Access API",
    ),
  },
  "third-party-scripts": {
    auto: "partial",
    left: "Justify each host, or remove it.",
    run(ctx) {
      const urls = [
        ...(ctx.browser?.requests ?? [])
          .filter((r) => r.type === "script")
          .map((r) => r.url),
        ...ctx.pages.flatMap((p) =>
          p
            .dom("script[src]")
            .toArray()
            .map((el) => p.resolve(el.attribs.src)),
        ),
      ].filter((u) => u && /^https?:/.test(u) && !ctx.isFirstParty(u));
      const hosts = [...new Set(urls.map((u) => new URL(u).hostname))];
      if (!hosts.length) return pass("No third-party scripts");
      return hosts.length > 5
        ? warn(`Scripts from ${hosts.length} other hosts`, hosts)
        : manual(`Scripts from ${count(hosts.length, "other host")}`, hosts);
    },
  },
};

// Only the path: a tracking host with "privacy" in its name is not a policy.
function safePath(url) {
  return url && URL.canParse(url) ? new URL(url).pathname : "";
}
