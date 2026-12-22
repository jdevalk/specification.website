import { parseCacheControl } from "../parse.mjs";
import { imageRequest, imageSources } from "../pixels.mjs";
import { headerRules } from "../speculation.mjs";
import {
  NO_BROWSER,
  answers,
  count,
  fail,
  feature,
  fromVisits,
  isObject,
  leaving,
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
    left: "Run DevTools → Application → Back/forward cache on key templates; Chrome hides its verdict from automated browsers.",
    run(ctx) {
      const noStore = perPage(ctx, (p) =>
        parseCacheControl(p.headers["cache-control"])["no-store"]
          ? "Cache-Control: no-store"
          : null,
      );
      const unload = fromVisits(ctx, (v) =>
        v.unload ? ["an unload handler blocks the back/forward cache"] : [],
      );
      if (
        !unload.length &&
        (ctx.browser?.vitals?.events.includes("unload") ||
          /addEventListener\(\s*["']unload["']|\bonunload\s*=/.test(ctx.js) ||
          ctx.pages.some((p) => p.$("body[onunload]").length))
      )
        unload.push("An unload handler blocks the back/forward cache");
      const sockets = ctx.browser?.sockets ?? [];
      return verdict({
        errors: unload,
        concerns: [
          ...noStore,
          ...sockets.map(
            (s) => `An open WebSocket can block the back/forward cache: ${s}`,
          ),
        ],
        ok: "No unload handler, open connection or Cache-Control: no-store",
      });
    },
  },
  "cache-control": {
    auto: "full",
    note: "Only you know how often each type of page changes.",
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
    left: "One lab load is not the 75th percentile of real users. Set CRUX_API_KEY to read field data, or check PageSpeed Insights.",
    needs: "browser",
    run(ctx) {
      const f = ctx.field;
      if (f && !f.error && !f.none) {
        // Google's "poor" thresholds fail; between "good" and "poor" is a concern.
        const rows = [
          ["LCP", f.lcp, 2500, 4000, (v) => `${(v / 1000).toFixed(1)} s`],
          ["INP", f.inp, 200, 500, (v) => `${v} ms`],
          ["CLS", f.cls, 0.1, 0.25, (v) => v.toFixed(2)],
        ].filter(([, v]) => v !== null);
        const say = ([name, v, , , show]) =>
          `${name} is ${show(v)} for real visitors`;
        return leaving(
          verdict({
            errors: rows.filter(([, v, , poor]) => v > poor).map(say),
            concerns: rows
              .filter(([, v, good, poor]) => v > good && v <= poor)
              .map(say),
            ok: rows.map(say).join(", "),
          }),
        );
      }
      const v = ctx.browser.vitals;
      const lcp = v?.lcp
        ? `LCP ${(v.lcp.time / 1000).toFixed(1)} s`
        : "LCP not reported";
      const text = `${lcp}, CLS ${v.cls.toFixed(2)} in the lab`;
      const outcome =
        v.lcp?.time > 2500 || v.cls > 0.1 ? warn(text) : pass(text);
      return f?.none
        ? leaving(
            outcome,
            "Too few Chrome users visit for field data; measure real visits yourself.",
          )
        : outcome;
    },
  },
  "critical-css": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const sheets = ctx.browser.facts.blocking.filter(
        (b) => b.type === "link" || /\.css\b/.test(b.url),
      );
      const size = ctx.stylesheets
        .filter((s) => sheets.some((b) => b.url === s.url))
        .reduce((n, s) => n + s.wireBytes, 0);
      const { slow } = ctx.browser;
      // Time spent after the first byte: the server's own delay is another topic.
      const paint = slow?.fcp ? slow.fcp - slow.ttfb : null;
      const when =
        paint === null
          ? ""
          : `; on slow 4G the first paint comes ${(paint / 1000).toFixed(1)} s after the first byte`;
      const heavy = sheets.length > 2 || size > 30 * 1024;
      return heavy || paint > 3000
        ? warn(
            `${count(sheets.length, "render-blocking stylesheet")}, ${kb(size)} compressed${when}`,
            sheets.map((s) => s.url),
          )
        : pass(
            sheets.length
              ? `${count(sheets.length, "small render-blocking stylesheet")} (${kb(size)})${when}`
              : `No render-blocking stylesheets${when}`,
          );
    },
  },
  "css-containment": {
    auto: "full",
    run: feature("css", /[;{\s]contain\s*:/, "CSS containment"),
  },
  "dynamic-viewport-units": {
    auto: "full",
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
    auto: "full",
    run(ctx) {
      const faces = fontFaces(ctx.css);
      const google = ctx.pages.some(
        (p) => p.$('link[href*="fonts.googleapis.com"]').length,
      );
      if (!faces.length && !google) return na("No web fonts found");
      const concerns = [];
      const shift = ctx.browser?.slow?.fontShift ?? 0;
      if (shift > 0.05)
        concerns.push(
          `Text jumps when a font arrives on slow 4G (layout shift ${shift.toFixed(2)})`,
        );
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
      return leaving(
        verdict({
          errors: hintErrors(ctx).filter((e) => e.includes("font preload")),
          concerns,
          ok: "Self-hosted WOFF2 with font-display set, and no jump when fonts arrive",
        }),
        !ctx.browser?.slow &&
          "Watch for text jumps when fonts arrive on a slow connection.",
      );
    },
  },
  "http1-workarounds": {
    auto: "full",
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
    auto: "full",
    async run(ctx, t) {
      if (!ctx.isHttps) return na("HTTP/2 and HTTP/3 need HTTPS");
      const alt = /\bh3(-\d+)?=/.test(ctx.home.headers["alt-svc"] ?? "");
      const record = ctx.dns && (await ctx.dns.query(ctx.host, "HTTPS"));
      if (ctx.browser?.quic)
        return pass("The browser loaded the home page over HTTP/3");
      if (alt || record?.records.some((r) => /\bh3\b/.test(r)))
        return leaving(
          pass(
            `HTTP/3 is advertised in ${alt ? "Alt-Svc" : "an HTTPS DNS record"}`,
          ),
          "Confirm that HTTP/3 connects, with http3check.net for instance; it could not be reached from here.",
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
    auto: "full",
    async run(ctx) {
      const errors = [];
      const concerns = [];
      const unsure = [];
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
        }
      if (!total) return na("No <img> elements on the scanned pages");
      const savings = new Map(
        (ctx.browser?.images?.savings ?? []).map((s) => [s.url, s]),
      );
      for (const url of imageSources(ctx)) {
        const res = await ctx.http.follow(url, imageRequest);
        const type = res.headers["content-type"] ?? "";
        const problem = trouble(res);
        const s = savings.get(url);
        if (problem)
          (problem === "broken" ? errors : unsure).push(answers(url, res));
        else if (s && s.now - s.webp > 20 * 1024 && s.webp < s.now * 0.7)
          concerns.push(
            `${url} is ${type}, ${kb(s.now)}; WebP at the same size would be ${kb(s.webp)}`,
          );
        else if (!s && /jpe?g|png|gif/.test(type) && res.wireBytes > 10240)
          concerns.push(`${url} is ${type}, ${kb(res.wireBytes)}`);
        else if (res.wireBytes > 200 * 1024)
          concerns.push(`${url} is ${kb(res.wireBytes)}`);
      }
      for (const i of ctx.browser?.facts?.oversized ?? [])
        concerns.push(`${i.url} is ${i.natural}px wide, shown at ${i.shown}px`);
      return leaving(
        verdict({
          errors,
          concerns,
          unsure,
          ok: `${count(total, "image")} with dimensions, and little to gain by re-encoding`,
        }),
        !ctx.browser?.images && NO_BROWSER,
      );
    },
  },
  "lazy-loading": {
    auto: "full",
    run(ctx) {
      const views = [
        ["desktop", ctx.home.url, ctx.browser?.vitals?.lcp],
        ...(ctx.browser?.phones ?? []).map((p) => ["phone", p.url, p.lcp]),
      ];
      const errors = views
        .filter(([, , lcp]) => lcp?.lazy)
        .map(
          ([where, url, lcp]) =>
            `${url}: the largest image on a ${where} is lazy-loaded: ${lcp.url}`,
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
      return leaving(
        verdict({
          errors,
          concerns,
          ok: "Nothing that should be lazy is eager, or the reverse",
        }),
        !ctx.browser?.phones && NO_BROWSER,
      );
    },
  },
  "long-tasks": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { tasks } = ctx.browser.vitals;
      const blocking = tasks.reduce((n, d) => n + Math.max(0, d - 50), 0);
      const longest = Math.round(Math.max(0, ...tasks));
      const tried = ctx.browser.widgets.flatMap((w) => w.widgets).length;
      const slow = ctx.browser.widgets.flatMap((w) =>
        w.slow
          .filter((s) => s.ms > 500)
          .map((s) => `${w.url}: a ${s.name} took ${Math.round(s.ms)} ms`),
      );
      // Total blocking time rather than any single task: the machine running
      // the scan is shared, and one 55 ms task says nothing about the site.
      return verdict({
        concerns: [
          ...(blocking > 200
            ? [
                `${count(tasks.length, "long task")} while loading; the longest took ${longest} ms`,
              ]
            : []),
          ...slow,
        ],
        ok: `${
          tasks.length
            ? `Little blocking while loading (longest task ${longest} ms)`
            : "No long tasks while loading"
        }${tried ? `, and ${count(tried, "menu or panel", "menus and panels")} respond quickly` : ""}`,
      });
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
    auto: "full",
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
    auto: "full",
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
    auto: "full",
    run(ctx) {
      if (
        !/(animation-timeline|scroll-timeline|view-timeline)[\w-]*\s*:/.test(
          ctx.css,
        )
      )
        return na("Scroll-driven animations are not used");
      const modes = ctx.browser?.modes?.filter((m) => m.moving) ?? [];
      const running = modes.flatMap((m) =>
        m.moving.filter((a) => a.scroll).map((a) => `${m.url}: ${a.name}`),
      );
      if (running.length)
        return fail(
          "Scroll-driven animations stay on with reduced motion",
          running,
        );
      if (modes.length) return pass("Switched off with reduced motion");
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
    auto: "full",
    async run(ctx, t) {
      const documents = [];
      for (const p of ctx.pages) {
        p.$('script[type="speculationrules"]')
          .toArray()
          .forEach((el) => documents.push([p.url, p.$(el).text()]));
        for (const { url, res, text } of await headerRules(ctx, p)) {
          if (trouble(res) === "unsure") return unknown(answers(url, res));
          documents.push([url, text]);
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
      errors.push(
        ...fromVisits(ctx, (v) => v.speculated).map(
          (s) => `Following this in advance has side effects, ${s}`,
        ),
      );
      return leaving(
        verdict({
          errors,
          ok: "Valid speculation rules that leave sign-out and basket links alone",
        }),
        !ctx.browser?.visits && NO_BROWSER,
      );
    },
  },
  vary: {
    auto: "full",
    note: "Only the server code shows whether every listed header really changes the answer.",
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
    auto: "full",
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
    auto: "full",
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
