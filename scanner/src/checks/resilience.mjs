import {
  count,
  fail,
  json,
  manual,
  na,
  pass,
  probe,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const LEAK =
  /(Traceback \(most recent call last\)|at [\w$.]+ \([^)]*\.(js|ts):\d+:\d+\)|Stack trace:|Fatal error: .* on line \d+|\.java:\d+\)|SQLSTATE\[|Exception in thread)/;

export async function manifestOf(ctx) {
  const link = ctx.pages.flatMap((p) => p.rel("manifest"))[0];
  return link ? { link, ...(await json(ctx, link.href)) } : null;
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
      const { noScript, facts } = ctx.browser;
      if (facts.text < 200)
        return manual("The home page holds too little text to compare");
      const share = Math.round((noScript.text / facts.text) * 100);
      const errors = [];
      if (share < 50)
        errors.push(
          `Without JavaScript only ${Math.min(share, 100)}% of the text is left`,
        );
      if (!noScript.links) errors.push("Without JavaScript there are no links");
      return verdict({
        errors,
        ok: `Text and ${count(noScript.links, "link")} survive without JavaScript`,
      });
    },
  },
  ipv6: {
    auto: "partial",
    left: "Run internet.nl to test that the IPv6 addresses answer and serve the same site.",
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
        : verdict({
            concerns: without.map((n) => `Name server ${n} has no AAAA record`),
            ok: "Web server and name servers have IPv6 addresses",
          });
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
    auto: "partial",
    left: "Go offline in DevTools and reload.",
    run(ctx) {
      if (ctx.browser?.serviceWorker)
        return pass("A service worker is registered");
      return /serviceWorker\s*\.\s*register\s*\(/.test(ctx.js)
        ? manual(
            "The code registers a service worker, but none was active after loading",
          )
        : na("No service worker");
    },
  },
  "pwa-manifest": {
    auto: "partial",
    left: "Install it on a phone and check the maskable icon.",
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
