import {
  count,
  fail,
  json,
  leaving,
  manual,
  na,
  pass,
  probe,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";
import { overIpv6 } from "../tls.mjs";

const LEAK =
  /(Traceback \(most recent call last\)|at [\w$.]+ \([^)]*\.(js|ts):\d+:\d+\)|Stack trace:|Fatal error: .* on line \d+|\.java:\d+\)|SQLSTATE\[|Exception in thread)/;

export async function manifestOf(ctx) {
  const link = ctx.pages.flatMap((p) => p.rel("manifest"))[0];
  return link ? { link, ...(await json(ctx, link.href)) } : null;
}

/** Names in DNS prove little until something answers on them. */
async function answersOverIpv6(ctx, addresses, without) {
  const concerns = without.map((n) => `Name server ${n} has no AAAA record`);
  const tries = await Promise.all(
    addresses
      .slice(0, 3)
      .map(async (a) => [a, await overIpv6(ctx.home.url, a)]),
  );
  // "Refused" is the server speaking. Anything else may be the network here.
  const refused = tries.filter(([, r]) => r.error === "ECONNREFUSED");
  const worked = tries.filter(([, r]) => r.status);
  const errors = refused.map(([a]) => `${a} refuses connections`);
  for (const [a, r] of worked)
    if (r.status !== ctx.home.status)
      errors.push(`${a} answers ${r.status}, not ${ctx.home.status}`);
  return leaving(
    verdict({
      errors,
      concerns,
      ok: worked.length
        ? "Name servers have IPv6 addresses, and the site answers over IPv6"
        : "Web server and name servers have IPv6 addresses",
    }),
    !worked.length &&
      !refused.length &&
      "Confirm with internet.nl that the IPv6 addresses answer; this scan has no IPv6 connection.",
  );
}

export default {
  "deprecation-and-sunset": {
    auto: "partial",
    left: "Check the responses of any API endpoint being retired.",
    run(ctx) {
      const hit = ctx.pages.find(
        (p) => p.headers.deprecation || p.headers.sunset,
      );
      if (!hit)
        return na("No Deprecation or Sunset header on the scanned pages");
      const { deprecation, sunset } = hit.headers;
      const at = Number(deprecation?.match(/^@(\d+)$/)?.[1]) * 1000;
      const end = Date.parse(sunset);
      const errors = [];
      if (deprecation && Number.isNaN(at))
        errors.push(
          `Deprecation is not a structured date (@seconds): ${deprecation}`,
        );
      if (sunset && Number.isNaN(end))
        errors.push(`Sunset is not an HTTP date: ${sunset}`);
      if (end < at) errors.push("Sunset is earlier than Deprecation");
      return verdict({ errors, ok: `Announced on ${hit.url}` });
    },
  },
  "error-pages": {
    auto: "partial",
    left: "Force a 500 in staging and check it leaks nothing.",
    run(ctx) {
      const { missing: m, missingPage: p } = ctx;
      if (!m.status)
        return unknown(`Could not request a missing page: ${m.error}`);
      if ([401, 403, 429].includes(m.status))
        return unknown(`A made-up URL answers ${m.status}`);
      if (m.status !== 404 && m.status !== 410)
        return fail(`A made-up URL answers ${m.status}, not 404`);
      const leak = m.text.match(LEAK)?.[0];
      if (leak) return fail("The error page leaks a stack trace", leak);
      if (!p) return warn("The 404 response is not an HTML page");
      const text = p.$("body").text().replace(/\s+/g, " ").trim();
      const onward = p
        .$("a[href]")
        .toArray()
        .some((el) => {
          const u = p.resolve(el.attribs.href);
          return u && new URL(u).origin === ctx.origin;
        });
      return verdict({
        concerns: [
          text.length < 40 && "The 404 page is almost empty",
          !onward && "The 404 page offers no link back into the site",
        ].filter(Boolean),
        ok: "A 404 with an explanation and links onward",
      });
    },
  },
  "graceful-degradation": {
    auto: "partial",
    left: "Use the main features with JavaScript off, forms included.",
    needs: "browser",
    run(ctx) {
      const { noScript, visits } = ctx.browser;
      const full = new Map(visits.map((v) => [v.url, v.text.length]));
      const errors = [];
      const concerns = [];
      let compared = 0;
      for (const n of noScript) {
        if (full.get(n.url) >= 200) {
          compared++;
          const share = Math.round((n.text / full.get(n.url)) * 100);
          if (share < 50)
            errors.push(
              `${n.url}: without JavaScript only ${share}% of the text is left`,
            );
        }
        if (!n.links)
          errors.push(`${n.url}: without JavaScript there are no links`);
        if (n.deadForms)
          concerns.push(
            `${n.url}: ${count(n.deadForms, "form")} without a submit button when JavaScript is off`,
          );
      }
      if (!compared && !errors.length)
        return manual("The pages hold too little text to compare");
      return verdict({
        errors,
        concerns,
        ok: `Text and links on ${count(noScript.length, "page")} survive without JavaScript`,
      });
    },
  },
  ipv6: {
    auto: "full",
    needs: "dns",
    async run(ctx, t) {
      const web = await ctx.dns.query(ctx.host, "AAAA");
      const zone = await ctx.dns.zone(ctx.host);
      const ns = zone && (await ctx.dns.query(zone, "NS"));
      if (!web) return unknown("DNS lookup failed");
      if (!web.records.length)
        return t.missing(`No AAAA record for ${ctx.host}`);
      if (!ns?.records.length)
        return unknown(
          `${ctx.host} has an AAAA record, but its name servers could not be read`,
        );
      const servers = await Promise.all(
        ns.records
          .slice(0, 6)
          .map(async (n) => [
            n,
            await ctx.dns.query(n.replace(/\.$/, ""), "AAAA"),
          ]),
      );
      const without = servers
        .filter(([, r]) => r && !r.records.length)
        .map(([n]) => n);
      return without.length === servers.length
        ? t.missing(
            "The site has IPv6, but none of its name servers do",
            without,
          )
        : answersOverIpv6(ctx, web.records, without);
    },
  },
  "maintenance-pages": {
    auto: "manual",
    left: "Only visible during maintenance. Switch it on in staging and expect 503 with Retry-After.",
  },
  "monitoring-uptime": {
    auto: "manual",
    left: "Trigger a controlled outage and time the alert. Monitoring is not visible from outside.",
  },
  "offline-support": {
    auto: "full",
    run(ctx) {
      const { serviceWorker, offline } = ctx.browser ?? {};
      if (serviceWorker)
        return offline
          ? offline.works
            ? pass("With the connection cut, the page still answers")
            : warn(
                "A service worker is registered, but the page is dead without a connection",
              )
          : manual("A service worker is registered; go offline and reload");
      return /serviceWorker\s*\.\s*register\s*\(/.test(ctx.js)
        ? manual(
            "The code registers a service worker, but none was active after loading",
          )
        : na("No service worker");
    },
  },
  "pwa-manifest": {
    auto: "full",
    async run(ctx, t) {
      const m = await manifestOf(ctx);
      if (!m) return t.missing("No <link rel=manifest>");
      if (m.state === "blocked" || m.state === "unreachable")
        return unknown(`${m.link.href} could not be read`);
      if (m.state !== "ok")
        return fail(
          `${m.link.href} is ${m.state === "invalid" ? "not valid JSON" : "missing"}`,
        );
      const d = m.data;
      const icons = Array.isArray(d.icons) ? d.icons : [];
      const errors = [];
      const concerns = [];
      if (!d.name && !d.short_name) errors.push("No name");
      if (!icons.length) errors.push("No icons");
      const loaded = await probe(
        ctx,
        icons
          .filter((i) => URL.canParse(i.src, m.res.url))
          .map((i) => new URL(i.src, m.res.url).href),
      );
      errors.push(...loaded.errors);
      const has = (n) =>
        icons.some((i) =>
          new RegExp(`\\b${n}x${n}\\b|\\bany\\b`).test(i.sizes ?? ""),
        );
      for (const n of [192, 512])
        if (icons.length && !has(n)) concerns.push(`No ${n}×${n} icon`);
      if (icons.length && !icons.some((i) => /maskable/.test(i.purpose ?? "")))
        concerns.push("No maskable icon");
      for (const i of ctx.browser?.images?.maskable ?? [])
        if (i.transparent)
          concerns.push(
            `${i.url} is maskable, but its corners are transparent, so launchers show a gap`,
          );
      if (d.start_url && URL.canParse(d.start_url, m.res.url)) {
        const start = new URL(d.start_url, m.res.url);
        if (start.origin !== ctx.origin)
          errors.push(`start_url is on another origin: ${start.href}`);
        else {
          const opened = await probe(ctx, [start.href]);
          errors.push(...opened.errors.map((e) => `start_url ${e}`));
        }
      }
      for (const k of ["start_url", "display"])
        if (!d[k]) concerns.push(`No ${k}`);
      if (!/^application\/manifest\+json/.test(m.type))
        concerns.push(`Served as "${m.type}"`);
      return verdict({
        errors,
        concerns,
        unsure: loaded.unsure,
        ok: "Complete manifest, and its icons load",
      });
    },
  },
  "redirect-by": {
    auto: "full",
    async run(ctx, t) {
      const hops = [
        ...ctx.redirected.flatMap((r) => r.res.hops),
        ...(ctx.plain?.status >= 300 && ctx.plain.status < 400
          ? [ctx.plain]
          : []),
      ];
      if (!hops.length) return na("No redirect came up during the scan");
      const silent = hops.filter(
        (h) => !h.headers["redirect-by"] && !h.headers["x-redirect-by"],
      );
      const legacy = hops.filter(
        (h) => !h.headers["redirect-by"] && h.headers["x-redirect-by"],
      );
      if (silent.length)
        return t.missing(
          `Redirects without a Redirect-By header: ${silent.length} of ${hops.length}`,
          silent.map((h) => h.url),
        );
      return legacy.length
        ? warn(
            "Only the legacy X-Redirect-By is sent",
            legacy.map((h) => h.url),
          )
        : pass(`${count(hops.length, "redirect")} named by Redirect-By`);
    },
  },
};
