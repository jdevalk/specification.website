import { parseCacheControl } from "../parse.mjs";
import {
  answers,
  count,
  fail,
  feature,
  isObject,
  na,
  pass,
  perPage,
  probe,
  trouble,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const TEXT =
  /^(text\/|application\/(javascript|json|xml|.+\+(xml|json))|image\/svg)/i;
// A content hash: 8+ characters holding a digit, right before the extension.
const FINGERPRINT = /[.\-_](?=[\w-]*\d)[\w-]{8,}\.(js|css|woff2?|mjs)$/i;

const assets = (ctx) => [...ctx.stylesheets, ...ctx.scripts];
const ownAssets = (ctx) => assets(ctx).filter((r) => ctx.isFirstParty(r.url));
const kb = (n) => `${Math.round(n / 1024)} KB`;

const fontFaces = (css) =>
  [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);

const hints = (ctx, ...rels) =>
  ctx.pages.flatMap((p) =>
    p.links
      .filter((l) => l.rel.some((r) => rels.includes(r)))
      .map((l) => ({ ...l, page: p.url })),
  );

const thirdPartyOrigins = (ctx) => [
  ...new Set(
    ctx.home
      .$("script[src],link[rel~=stylesheet][href]")
      .toArray()
      .map((el) => ctx.home.resolve(el.attribs.src ?? el.attribs.href))
      .filter((u) => u && !ctx.isFirstParty(u))
      .map((u) => new URL(u).origin),
  ),
];

function hintErrors(ctx) {
  const errors = [];
  for (const l of hints(ctx, "preload")) {
    if (!l.params.as) errors.push(`${l.page}: preload without "as": ${l.href}`);
    else if (l.params.as === "font" && l.params.crossorigin === undefined)
      errors.push(
        `${l.page}: font preload without crossorigin is fetched twice: ${l.href}`,
      );
  }
  return errors;
}

export default {
  bfcache: {
    auto: "partial",
    left: "Run DevTools → Application → Back/forward cache on key templates.",
    run(ctx) {
      const noStore = perPage(ctx, (p) =>
        parseCacheControl(p.headers["cache-control"])["no-store"]
          ? "Cache-Control: no-store"
          : null,
      );
      const unload =
        ctx.browser?.vitals?.events.includes("unload") ||
        /addEventListener\(\s*["']unload["']|\bonunload\s*=/.test(ctx.js) ||
        ctx.pages.some((p) => p.$("body[onunload]").length);
      return verdict({
        errors: unload
          ? ["An unload handler blocks the back/forward cache"]
          : [],
        concerns: noStore,
        ok: "No unload handler and no Cache-Control: no-store",
      });
    },
  },
  "cache-control": {
    auto: "partial",
    left: "Check the lifetimes suit how often each type of page changes.",
    run(ctx) {
      const errors = [];
      const concerns = [];
      for (const p of ctx.pages) {
        const raw = p.headers["cache-control"];
        const c = parseCacheControl(raw);
        if (!raw) errors.push(`${p.url}: no Cache-Control`);
        else if (c.immutable || Number(c["max-age"]) > 86400)
          errors.push(
            `${p.url}: HTML is cached in the browser for too long (${raw})`,
          );
      }
      for (const a of ownAssets(ctx)) {
        const raw = a.headers["cache-control"];
        const c = parseCacheControl(raw);
        if (!raw) errors.push(`${a.url}: no Cache-Control`);
        else if (
          FINGERPRINT.test(new URL(a.url).pathname) &&
          !(Number(c["max-age"]) >= 31536000)
        )
          concerns.push(
            `${a.url} looks fingerprinted, but is not cached for a year (${raw})`,
          );
        if (c["must-revalidate"] && c["stale-if-error"])
          concerns.push(`${a.url}: must-revalidate cancels stale-if-error`);
      }
      return verdict({
        errors,
        concerns,
        ok: "Sensible lifetimes on pages, stylesheets and scripts",
      });
    },
  },
  compression: {
    auto: "full",
    run(ctx) {
      const seen = [
        ...ctx.pages.map((p) => ({ ...p, body: p.body })),
        ...ownAssets(ctx),
      ].filter(
        (r) =>
          TEXT.test(r.headers["content-type"] ?? "") && r.body.length > 1400,
      );
      if (!seen.length) return na("Every text response is too small to matter");
      const plain = seen.filter((r) => !r.headers["content-encoding"]);
      const gzip = seen.filter((r) => r.headers["content-encoding"] === "gzip");
      return verdict({
        errors: plain.map(
          (r) => `${r.url} is sent uncompressed (${kb(r.body.length)})`,
        ),
        concerns: gzip.map(
          (r) => `${r.url} is gzipped although the client accepts Brotli`,
        ),
        ok: `${count(seen.length, "text response")} compressed with ${[...new Set(seen.map((r) => r.headers["content-encoding"]))].join(", ")}`,
      });
    },
  },
  "compression-dictionary-transport": {
    auto: "full",
    run(ctx) {
      const seeds = [...ctx.pages, ...assets(ctx)].filter(
        (r) => r.headers["use-as-dictionary"],
      );
      const linked = hints(ctx, "compression-dictionary");
      if (!seeds.length && !linked.length) return na("No dictionary offered");
      const bad = seeds.filter(
        (r) => !/match\s*=\s*"/.test(r.headers["use-as-dictionary"]),
      );
      return verdict({
        errors: bad.map(
          (r) => `${r.url}: Use-As-Dictionary has no match pattern`,
        ),
        ok: `${count(seeds.length + linked.length, "dictionary offer")}`,
      });
    },
  },
  "conditional-requests": {
    auto: "full",
    async run(ctx, t) {
      const targets = [
        ...ctx.pages.slice(0, 2),
        ...ownAssets(ctx).slice(0, 4),
      ].filter(
        (r) => !parseCacheControl(r.headers["cache-control"])["no-store"],
      );
      if (!targets.length) return na("Nothing cacheable to revalidate");
      const bare = targets.filter(
        (r) => !r.headers.etag && !r.headers["last-modified"],
      );
      const errors = [];
      for (const r of targets.filter((x) => !bare.includes(x))) {
        const { etag } = r.headers;
        const res = await ctx.http.get(r.url, {
          fresh: true,
          headers: etag
            ? { "if-none-match": etag }
            : { "if-modified-since": r.headers["last-modified"] },
        });
        if (res.status === 200 && (!etag || res.headers.etag === etag))
          errors.push(
            `${r.url} ignores ${etag ? "If-None-Match" : "If-Modified-Since"} and resends the body`,
          );
      }
      if (bare.length === targets.length)
        return t.missing("No ETag or Last-Modified on anything checked");
      return verdict({
        errors,
        concerns: bare.map((r) => `${r.url}: no ETag or Last-Modified`),
        ok: `${count(targets.length, "resource")} revalidated`,
      });
    },
  },
  "core-web-vitals": {
    auto: "partial",
    left: "One lab load is not the 75th percentile of real users, and cannot measure INP. Check field data in PageSpeed Insights or Search Console.",
    needs: "browser",
    run(ctx) {
      const v = ctx.browser.vitals;
      const lcp = v?.lcp
        ? `LCP ${(v.lcp.time / 1000).toFixed(1)} s`
        : "LCP not reported";
      const text = `${lcp}, CLS ${v.cls.toFixed(2)} in the lab`;
      return v.lcp?.time > 2500 || v.cls > 0.1 ? warn(text) : pass(text);
    },
  },
  "critical-css": {
    auto: "partial",
    left: "Look at the first paint on a throttled connection.",
    needs: "browser",
    run(ctx) {
      const sheets = ctx.browser.facts.blocking.filter(
        (b) => b.type === "link" || /\.css\b/.test(b.url),
      );
      const size = ctx.stylesheets
        .filter((s) => sheets.some((b) => b.url === s.url))
        .reduce((n, s) => n + s.wireBytes, 0);
      if (!sheets.length) return pass("No render-blocking stylesheets");
      return sheets.length > 2 || size > 30 * 1024
        ? warn(
            `${count(sheets.length, "render-blocking stylesheet")}, ${kb(size)} compressed`,
            sheets.map((s) => s.url),
          )
        : pass(
            `${count(sheets.length, "small render-blocking stylesheet")} (${kb(size)})`,
          );
    },
  },
  "css-containment": {
    auto: "partial",
    left: "Only worth adding where a profile shows layout cost.",
    run: feature("css", /[;{\s]contain\s*:/, "CSS containment"),
  },
  "dynamic-viewport-units": {
    auto: "partial",
    left: "Scroll full-height sections on a real phone.",
    run(ctx) {
      const modern = /\d(dvh|svh|lvh)\b/.test(ctx.css);
      return /(^|[^\d.])100vh\b/.test(ctx.css) && !modern
        ? warn("100vh is used without a dvh or svh alternative")
        : modern
          ? pass("dvh, svh or lvh is in use")
          : na("No full-height sizing found");
    },
  },
  "early-hints": {
    auto: "full",
    run(ctx) {
      const hinted = ctx.pages.filter((p) =>
        p.informational?.some((i) => i.status === 103),
      );
      return hinted.length
        ? pass(`103 Early Hints on ${count(hinted.length, "page")}`)
        : na(
            "No 103 response (many servers only send it over HTTP/2, which this check does not use)",
          );
    },
  },
  "font-loading": {
    auto: "partial",
    left: "Watch for text jumps on a slow connection.",
    run(ctx) {
      const faces = fontFaces(ctx.css);
      const google = ctx.pages.some(
        (p) => p.$('link[href*="fonts.googleapis.com"]').length,
      );
      if (!faces.length && !google) return na("No web fonts found");
      const concerns = [];
      if (google || /url\([^)]*fonts\.gstatic\.com/.test(ctx.css))
        concerns.push(
          "Fonts are loaded from Google instead of being self-hosted",
        );
      const remote = faces.filter((f) => /url\(/.test(f));
      const noDisplay = remote.filter(
        (f) => !/font-display\s*:/.test(f),
      ).length;
      if (noDisplay)
        concerns.push(
          `${count(noDisplay, "@font-face rule")} without font-display`,
        );
      const old = remote.filter((f) => !/woff2|data:/.test(f)).length;
      if (old)
        concerns.push(
          `${count(old, "@font-face rule")} without a WOFF2 source`,
        );
      return verdict({
        errors: hintErrors(ctx).filter((e) => e.includes("font preload")),
        concerns,
        ok: "Self-hosted WOFF2 with font-display set",
      });
    },
  },
  "http1-workarounds": {
    auto: "partial",
    left: "Judge whether bundles are split sensibly.",
    run(ctx) {
      const urls = [
        ...(ctx.browser?.requests ?? []).map((r) => r.url),
        ...assets(ctx).map((r) => r.url),
      ].filter((u) => URL.canParse(u));
      const shards = new Set(
        urls
          .map((u) => new URL(u).hostname)
          .filter(
            (h) =>
              ctx.isFirstParty(`https://${h}`) &&
              /^(static|assets?|img|images?|cdn|media|s)-?\d+\./.test(h),
          ),
      );
      const sprites =
        ctx.css.match(/url\([^)]*sprites?[^)]*\.(png|gif|webp|jpe?g)/gi) ?? [];
      return verdict({
        concerns: [
          shards.size > 1 && `Sharded asset hosts: ${[...shards].join(", ")}`,
          sprites.length && `Image sprite: ${sprites[0]}`,
        ].filter(Boolean),
        ok: "No domain sharding or image sprites found",
      });
    },
  },
  http3: {
    auto: "partial",
    left: "Confirm with http3check.net; this reads what is advertised, not a QUIC handshake.",
    async run(ctx, t) {
      if (!ctx.isHttps) return na("HTTP/2 and HTTP/3 need HTTPS");
      const alt = /\bh3(-\d+)?=/.test(ctx.home.headers["alt-svc"] ?? "");
      const record = ctx.dns && (await ctx.dns.query(ctx.host, "HTTPS"));
      if (alt || record?.records.some((r) => /\bh3\b/.test(r)))
        return pass(
          `HTTP/3 is advertised in ${alt ? "Alt-Svc" : "an HTTPS DNS record"}`,
        );
      if (!ctx.tls || ctx.tls.error)
        return unknown(
          "HTTP/3 is not advertised, and the TLS handshake could not be inspected for HTTP/2",
        );
      return ctx.tls.alpn === "h2"
        ? t.missing("HTTP/2 only; HTTP/3 is not advertised")
        : fail("Neither HTTP/2 nor HTTP/3");
    },
  },
  "image-optimization": {
    auto: "partial",
    left: "Compare the heaviest images at several quality settings.",
    async run(ctx) {
      const errors = [];
      const concerns = [];
      const unsure = [];
      const sources = new Set();
      let total = 0;
      for (const p of ctx.pages)
        for (const el of p.$("img[src]").toArray()) {
          if (p.$(el).closest("noscript").length) continue;
          total++;
          const { src, width, height, style = "" } = el.attribs;
          if (
            !(width && height) &&
            !/aspect-ratio|(width.*height|height.*width)/.test(style)
          )
            errors.push(
              `${p.url}: no width and height on ${src.slice(0, 120)}`,
            );
          const url = p.resolve(src);
          if (
            url?.startsWith("http") &&
            !p
              .$(el)
              .closest("picture")
              .find("source[type*=avif],source[type*=webp]").length
          )
            sources.add(url);
        }
      if (!total) return na("No <img> elements on the scanned pages");
      for (const url of [...sources].slice(0, 8)) {
        const res = await ctx.http.follow(url, {
          headers: {
            accept: "image/avif,image/webp,image/svg+xml,image/*,*/*;q=0.8",
          },
        });
        const type = res.headers["content-type"] ?? "";
        const problem = trouble(res);
        if (problem)
          (problem === "broken" ? errors : unsure).push(answers(url, res));
        else if (/jpe?g|png|gif/.test(type) && res.wireBytes > 10240)
          concerns.push(`${url} is ${type}, ${kb(res.wireBytes)}`);
        else if (res.wireBytes > 200 * 1024)
          concerns.push(`${url} is ${kb(res.wireBytes)}`);
      }
      for (const i of ctx.browser?.facts?.oversized ?? [])
        concerns.push(`${i.url} is ${i.natural}px wide, shown at ${i.shown}px`);
      return verdict({
        errors,
        concerns,
        unsure,
        ok: `${count(total, "image")} sized and in modern formats`,
      });
    },
  },
  "lazy-loading": {
    auto: "partial",
    left: "Check other templates' largest image on a phone.",
    run(ctx) {
      const lcp = ctx.browser?.vitals?.lcp;
      if (lcp?.lazy)
        return fail(
          "The largest image on the home page is lazy-loaded",
          lcp.url,
        );
      const concerns = perPage(ctx, (p) => {
        const images = p.$("img").length;
        const lazy = p.$("img[loading=lazy]").length;
        const frames = p.$("iframe[src]:not([loading=lazy])").length;
        return [
          images > 6 && !lazy && `${images} images, none lazy-loaded`,
          frames && `${count(frames, "iframe")} not lazy-loaded`,
        ].filter(Boolean);
      });
      if (!ctx.pages.some((p) => p.$("img,iframe").length))
        return na("No images or iframes");
      return verdict({
        concerns,
        ok: "Nothing that should be lazy is eager, or the reverse",
      });
    },
  },
  "long-tasks": {
    auto: "partial",
    left: "Repeat the main interactions with the CPU throttled.",
    needs: "browser",
    run(ctx) {
      const { tasks } = ctx.browser.vitals;
      const blocking = tasks.reduce((n, d) => n + Math.max(0, d - 50), 0);
      const longest = Math.round(Math.max(0, ...tasks));
      // Total blocking time rather than any single task: the machine running
      // the scan is shared, and one 55 ms task says nothing about the site.
      return blocking > 200
        ? warn(
            `${count(tasks.length, "long task")} while loading; the longest took ${longest} ms`,
          )
        : pass(
            tasks.length
              ? `Little blocking while loading (longest task ${longest} ms)`
              : "No long tasks while loading",
          );
    },
  },
  "no-vary-search": {
    auto: "full",
    run(ctx, t) {
      const value = ctx.home.headers["no-vary-search"];
      if (!value) return t.missing("No No-Vary-Search header on the home page");
      return /^\s*((params|key-order|except)(\s*=\s*(\([^)]*\)|\?[01]))?\s*(,\s*|$))+$/.test(
        value,
      )
        ? pass(value)
        : fail(`Not a valid value: ${value}`);
    },
  },
  "preload-prefetch-preconnect": {
    auto: "partial",
    left: "Check in the network panel that hinted resources start earlier.",
    async run(ctx) {
      const { errors, unsure } = await probe(
        ctx,
        hints(ctx, "preload", "modulepreload").map((l) => l.href),
      );
      const known = new Set(
        hints(ctx, "preconnect", "dns-prefetch")
          .filter((l) => URL.canParse(l.href))
          .map((l) => new URL(l.href).origin),
      );
      const cold = thirdPartyOrigins(ctx).filter((o) => !known.has(o));
      return verdict({
        errors: [...hintErrors(ctx), ...errors],
        unsure,
        concerns: cold.map(
          (o) => `No preconnect for ${o}, used in the initial HTML`,
        ),
        ok: "Preloads resolve, and no early third-party origin lacks a preconnect",
      });
    },
  },
  "resource-hints": {
    auto: "partial",
    left: "Look for Chrome's console warning about unused preloads.",
    run(ctx) {
      const all = hints(
        ctx,
        "preload",
        "modulepreload",
        "preconnect",
        "dns-prefetch",
        "prefetch",
      );
      if (!all.length) return na("No resource hints in use");
      const many = perPage(ctx, (p) => {
        const n = p.links.filter((l) => l.rel.includes("preconnect")).length;
        return n > 4 ? `${n} preconnects compete with each other` : null;
      });
      const unused = (ctx.browser?.consoleErrors ?? []).filter((m) =>
        /preloaded using link preload but not used/.test(m),
      );
      return verdict({
        errors: hintErrors(ctx),
        concerns: [...many, ...unused],
        ok: `${count(all.length, "hint")}, all well-formed`,
      });
    },
  },
  "script-loading": {
    auto: "full",
    run(ctx) {
      const concerns = perPage(ctx, (p) =>
        p
          .$("head script[src]")
          .toArray()
          .filter(
            ({ attribs: a }) =>
              a.defer === undefined &&
              a.async === undefined &&
              a.type !== "module" &&
              a.nomodule === undefined,
          )
          .map((el) => `blocks parsing: ${el.attribs.src}`),
      );
      return verdict({ concerns, ok: "No parser-blocking scripts in <head>" });
    },
  },
  "scroll-driven-animations": {
    auto: "partial",
    left: "Check the page without support and with reduced motion.",
    run(ctx) {
      if (
        !/(animation-timeline|scroll-timeline|view-timeline)[\w-]*\s*:/.test(
          ctx.css,
        )
      )
        return na("Scroll-driven animations are not used");
      return /prefers-reduced-motion/.test(ctx.css)
        ? pass("In use, with reduced motion handled")
        : fail("In use without a prefers-reduced-motion rule");
    },
  },
  "scrollbar-gutter": {
    auto: "full",
    run: (ctx, t) =>
      /scrollbar-gutter\s*:\s*stable/.test(ctx.css)
        ? pass("scrollbar-gutter: stable is set")
        : t.missing("No scrollbar-gutter: stable in the CSS"),
  },
  "server-timing": {
    auto: "full",
    run(ctx) {
      const v = ctx.pages.map((p) => p.headers["server-timing"]).find(Boolean);
      return v ? pass(v) : na("No Server-Timing header");
    },
  },
  "speculation-rules": {
    auto: "partial",
    left: "Check that no rule matches sign-out or add-to-basket links.",
    async run(ctx, t) {
      const documents = [];
      for (const p of ctx.pages) {
        p.$('script[type="speculationrules"]')
          .toArray()
          .forEach((el) => documents.push([p.url, p.$(el).text()]));
        for (const m of (p.headers["speculation-rules"] ?? "").matchAll(
          /"([^"]+)"/g,
        )) {
          const url = p.resolve(m[1]);
          const res = await ctx.http.follow(url);
          if (trouble(res) === "unsure") return unknown(answers(url, res));
          documents.push([url, res.status === 200 ? res.text : ""]);
        }
      }
      if (!documents.length)
        return /speculationrules/.test(ctx.js)
          ? pass("Speculation rules are added by script")
          : t.missing("No speculation rules in the HTML or headers");
      const errors = [];
      for (const [where, text] of documents)
        try {
          const rules = JSON.parse(text);
          if (!isObject(rules) || !(rules.prefetch || rules.prerender))
            errors.push(`${where}: rules hold no prefetch or prerender list`);
        } catch {
          errors.push(`${where}: speculation rules are not valid JSON`);
        }
      return verdict({ errors, ok: "Valid speculation rules" });
    },
  },
  vary: {
    auto: "partial",
    left: "Each listed header should trace to a real branch on the server.",
    run(ctx) {
      const errors = [];
      const concerns = [];
      for (const r of [...ctx.pages, ...ownAssets(ctx)]) {
        const cacheable = !/no-store|private/.test(
          r.headers["cache-control"] ?? "",
        );
        const vary = (r.headers.vary ?? "")
          .toLowerCase()
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (vary.includes("*"))
          errors.push(`${r.url}: Vary: * makes it uncacheable`);
        for (const wide of ["user-agent", "cookie"])
          if (cacheable && vary.includes(wide))
            concerns.push(
              `${r.url}: Vary: ${wide} splits the cache per visitor`,
            );
        if (
          cacheable &&
          r.headers["content-encoding"] &&
          !vary.includes("accept-encoding") &&
          !vary.includes("*")
        )
          concerns.push(`${r.url}: compressed, but Vary lacks Accept-Encoding`);
      }
      return verdict({
        errors,
        concerns,
        ok: "Vary matches the negotiation seen, and is not too broad",
      });
    },
  },
  "view-transitions": {
    auto: "partial",
    left: "Turn on reduced motion and navigate.",
    run(ctx) {
      if (
        !/@view-transition\b|view-transition-name\s*:/.test(ctx.css) &&
        !/startViewTransition/.test(ctx.js)
      )
        return na("View transitions are not used");
      return /prefers-reduced-motion/.test(ctx.css + ctx.js)
        ? pass("In use, with reduced motion handled")
        : fail("In use without a prefers-reduced-motion rule");
    },
  },
  "visibility-aware-rendering": {
    auto: "partial",
    left: "Profile a long page with and without it.",
    run(ctx) {
      if (!/content-visibility\s*:\s*auto/.test(ctx.css))
        return na("content-visibility: auto is not used");
      return /contain-intrinsic-(size|height|block-size)/.test(ctx.css)
        ? pass("content-visibility: auto with an intrinsic size")
        : warn(
            "content-visibility: auto without contain-intrinsic-size makes the scrollbar jump",
          );
    },
  },
};
