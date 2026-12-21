import {
  answers,
  count,
  fail,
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

/** Every JSON-LD block on a page: parsed nodes plus parse errors. */
export function jsonLd(page) {
  const nodes = [];
  const errors = [];
  page
    .$('script[type="application/ld+json"]')
    .toArray()
    .forEach((el) => {
      try {
        const data = JSON.parse(page.$(el).text());
        for (const block of [data].flat()) {
          if (!isObject(block)) continue;
          const context = JSON.stringify(block["@context"] ?? "");
          for (const n of [block["@graph"] ?? block].flat())
            if (isObject(n)) nodes.push({ ...n, _context: context });
        }
      } catch (e) {
        errors.push(`JSON-LD does not parse: ${e.message}`);
      }
    });
  return { nodes, errors };
}

const typesOf = (n) => [n["@type"] ?? []].flat();

export const structuredData = (ctx, t) => {
  const errors = [];
  let blocks = 0;
  const types = new Set();
  for (const p of ctx.pages) {
    const { nodes, errors: broken } = jsonLd(p);
    errors.push(...broken.map((e) => `${p.url}: ${e}`));
    blocks += nodes.length;
    for (const n of nodes) {
      typesOf(n).forEach((x) => types.add(x));
      if (!typesOf(n).length && !(n["@id"] && Object.keys(n).length <= 2))
        errors.push(`${p.url}: a JSON-LD node has no @type`);
      if (!/schema\.org/.test(n._context))
        errors.push(`${p.url}: JSON-LD @context is not schema.org`);
    }
  }
  if (!blocks && !errors.length)
    return ctx.pages.some((p) => p.$("[itemscope], [typeof]").length)
      ? warn("Only microdata or RDFa found; JSON-LD is what consumers expect")
      : t.missing("No structured data on any scanned page");
  return verdict({
    errors,
    ok: `JSON-LD parses; types: ${[...types].join(", ")}`,
  });
};

const robotsOf = (p) =>
  [p.meta("robots"), p.headers["x-robots-tag"]]
    .filter(Boolean)
    .join(", ")
    .toLowerCase();

export default {
  "heading-hierarchy": {
    auto: "partial",
    left: "Read the heading outline as a table of contents.",
    run(ctx) {
      const errors = [];
      const concerns = [];
      for (const p of ctx.pages) {
        const hs = p
          .dom("h1,h2,h3,h4,h5,h6")
          .toArray()
          .filter(
            (el) => !p.dom(el).closest("[hidden],template,dialog").length,
          );
        if (!hs.length) {
          errors.push(`${p.url}: no headings`);
          continue;
        }
        const h1 = hs.filter((h) => h.name === "h1").length;
        if (h1 !== 1) concerns.push(`${p.url}: ${h1} <h1> elements`);
        let last = 0;
        for (const h of hs) {
          const level = Number(h.name[1]);
          const text = p.dom(h).text().trim();
          if (!text && !p.dom(h).find("img[alt]").length)
            errors.push(`${p.url}: empty <${h.name}>`);
          if (last && level > last + 1)
            errors.push(
              `${p.url}: <h${last}> is followed by <h${level}> "${text.slice(0, 60)}"`,
            );
          last = level;
        }
      }
      return verdict({
        errors,
        concerns,
        ok: "One <h1> per page and no skipped levels",
      });
    },
  },
  "meta-robots": {
    auto: "partial",
    left: "Confirm that staging and private pages are noindex.",
    run(ctx) {
      const concerns = ctx.pages
        .filter((p) => /\b(noindex|none)\b/.test(robotsOf(p)))
        .map(
          (p) =>
            `${p.url}: is noindex, although it is linked or in the sitemap`,
        );
      if (/\b(noindex|none)\b/.test(robotsOf(ctx.home)))
        return fail(
          `The home page is noindex ("${robotsOf(ctx.home)}")`,
          concerns,
        );
      const errors = perPage(ctx, (p) => {
        const tag = p.meta("robots")?.toLowerCase();
        return tag && /\bnoindex\b/.test(tag) && /(^|[\s,])index\b/.test(tag)
          ? `contradictory directives "${tag}"`
          : null;
      });
      return verdict({
        errors,
        concerns,
        ok: "Every scanned page may be indexed",
      });
    },
  },
  redirects: {
    auto: "partial",
    left: "Check that known old URLs redirect to their replacements.",
    async run(ctx) {
      const errors = [];
      const concerns = [];
      for (const { from, res } of ctx.redirected) {
        if (/redirect/i.test(res.error ?? ""))
          errors.push(`${from}: ${res.error}`);
        else if (res.hops.length > 1)
          concerns.push(`${from} takes ${res.hops.length} redirects`);
      }
      const { protocol, hostname } = new URL(ctx.origin);
      if (!ctx.isLocal && hostname.split(".").length <= 3) {
        const other = hostname.startsWith("www.")
          ? hostname.slice(4)
          : `www.${hostname}`;
        const alternate = await ctx.http.follow(`${protocol}//${other}/`);
        if (
          alternate.status === 200 &&
          new URL(alternate.url).hostname === other
        )
          concerns.push(`${other} and ${hostname} both answer 200; pick one`);
        if (
          alternate.hops[0] &&
          [302, 303, 307].includes(alternate.hops[0].status)
        )
          concerns.push(
            `${other} redirects with a temporary ${alternate.hops[0].status}`,
          );
      }
      return verdict({
        errors,
        concerns,
        ok: "No chains or loops among the URLs scanned",
      });
    },
  },
  "robots-txt": {
    auto: "partial",
    left: "Confirm the rules match what you want crawled.",
    run(ctx, t) {
      const res = ctx.robotsRes;
      const type = res.headers["content-type"] ?? "";
      if (res.error) return unknown(`/robots.txt: ${res.error}`);
      if (res.status >= 500)
        return fail(
          `/robots.txt answers ${res.status}, which crawlers treat as "disallow everything"`,
        );
      if (res.status !== 200)
        return t.missing(`/robots.txt answers ${res.status}`);
      if (/text\/html/.test(type))
        return fail("/robots.txt returns an HTML page");
      const errors = [];
      const everyone = ctx.robots.groups.filter((g) => g.agents.includes("*"));
      if (
        everyone.some((g) => g.rules.some((r) => !r.allow && r.path === "/")) &&
        !everyone.some((g) => g.rules.some((r) => r.allow && r.path))
      )
        errors.push('"User-agent: *" is disallowed from the whole site');
      return verdict({
        errors,
        concerns: [
          !/^text\/plain/i.test(type) && `Served as "${type}", not text/plain`,
          !ctx.robots.sitemaps.length && "No Sitemap: line",
          ctx.robots.orphans.length &&
            `Rules outside any User-agent group: ${ctx.robots.orphans[0]}`,
        ].filter(Boolean),
        ok: `Valid, with ${count(ctx.robots.groups.length, "group")} and a Sitemap line`,
      });
    },
  },
  "xml-sitemaps": {
    auto: "partial",
    left: "Check that the sitemap lists everything it should.",
    run(ctx, t) {
      const s = ctx.sitemap;
      if (!s)
        return t.missing("No sitemap in robots.txt or at the usual paths");
      const errors = [];
      const concerns = [];
      const unsure = [
        ...s.childResults
          .filter((c) => trouble(c.res) === "unsure")
          .map((c) => answers(c.url, c.res)),
        ...ctx.unsure.filter((b) => b.inSitemap).map((b) => answers(b.url, b)),
      ];
      for (const u of [s, ...s.childResults]) {
        if (trouble(u.res)) continue;
        if (
          !/xml/.test(u.res.headers["content-type"] ?? "") &&
          !/\.gz$/.test(u.url)
        )
          concerns.push(
            `${u.url} is served as "${u.res.headers["content-type"]}"`,
          );
      }
      if (!s.urls.length && !unsure.length)
        errors.push("The sitemap lists no URLs");
      const relative = s.urls.filter((u) => !URL.canParse(u));
      if (relative.length) errors.push(`Not absolute: ${relative[0]}`);
      if (
        s.urls.some((u) => URL.canParse(u) && new URL(u).origin !== ctx.origin)
      )
        concerns.push(
          `Lists URLs on another origin, e.g. ${s.urls.find((u) => URL.canParse(u) && new URL(u).origin !== ctx.origin)}`,
        );
      for (const b of ctx.broken.filter((b) => b.inSitemap))
        errors.push(`Listed, but ${answers(b.url, b)}`);
      for (const r of ctx.redirected.filter((r) => s.urls.includes(r.from)))
        errors.push(`${r.from} is listed but redirects`);
      const units = s.isIndex ? s.childResults : [s];
      if (units.some((u) => u.urls.length > 50000))
        errors.push("A sitemap file lists more than 50,000 URLs");
      return verdict({
        errors,
        concerns,
        unsure,
        ok: `${s.url} lists ${count(s.urls.length, "URL")}${s.children.length > 3 ? " in the first three files" : ""}`,
      });
    },
  },
  "sitemap-index": {
    auto: "full",
    async run(ctx) {
      const s = ctx.sitemap;
      if (!s) return na("No sitemap found");
      if (!s.isIndex)
        return s.urls.length > 50000
          ? fail(`${s.urls.length} URLs in one file; the limit is 50,000`)
          : na("One sitemap file is enough at this size");
      const { errors, unsure } = await probe(ctx, s.children, {
        limit: 3,
        judge: (res, url) =>
          /<urlset\b/.test(res.text) || /\.gz$/.test(url)
            ? null
            : `${url} is not a sitemap`,
      });
      return verdict({
        errors,
        unsure,
        ok: `Index with ${count(s.children.length, "child sitemap")}; checked ${s.childResults.length}`,
      });
    },
  },
  "image-sitemaps": {
    auto: "partial",
    left: "Decide whether images here are hard for crawlers to discover.",
    async run(ctx) {
      const units = ctx.sitemap
        ? [ctx.sitemap, ...ctx.sitemap.childResults]
        : [];
      const images = units.flatMap((u) =>
        u
          .$("image\\:image > image\\:loc")
          .toArray()
          .map((el) => u.$(el).text().trim()),
      );
      if (!images.length) return na("No image sitemap entries");
      const { errors, unsure } = await probe(ctx, images, {
        limit: 3,
        judge: (res, url) =>
          /^image\//.test(res.headers["content-type"] ?? "")
            ? null
            : `${url} is not an image`,
      });
      return verdict({
        errors,
        unsure,
        ok: `${count(images.length, "image")} listed; sampled images load`,
      });
    },
  },
  "soft-404": {
    auto: "full",
    run(ctx) {
      const m = ctx.missing;
      if (!m.status)
        return unknown(`Could not request a missing page: ${m.error}`);
      if (m.status === 404 || m.status === 410)
        return pass(`A made-up URL answers ${m.status}`);
      if (m.status === 200)
        return fail(
          m.hops.length
            ? `A made-up URL redirects to ${m.url} instead of answering 404`
            : "A made-up URL answers 200 instead of 404",
        );
      return m.status >= 500
        ? fail(`A made-up URL answers ${m.status}`)
        : unknown(`A made-up URL answers ${m.status}`);
    },
  },
  "structured-data": {
    auto: "partial",
    left: "Check that the markup matches what the page shows.",
    run: structuredData,
  },
  breadcrumbs: {
    auto: "partial",
    left: "Check the trail is visible and its last item is not a link.",
    run(ctx, t) {
      const deep = ctx.pages.filter(
        (p) => new URL(p.url).pathname.split("/").filter(Boolean).length > 1,
      );
      if (!deep.length)
        return na("No scanned page is deep enough to need a trail");
      const errors = [];
      const bare = [];
      for (const p of deep) {
        const list = jsonLd(p).nodes.filter((n) =>
          typesOf(n).includes("BreadcrumbList"),
        );
        if (!list.length) bare.push(p.url);
        for (const b of list) {
          const items = [b.itemListElement ?? []].flat();
          if (!items.length) errors.push(`${p.url}: BreadcrumbList is empty`);
          else if (items.some((i, n) => Number(i.position) !== n + 1))
            errors.push(`${p.url}: BreadcrumbList positions are not 1, 2, 3…`);
        }
      }
      if (bare.length === deep.length)
        return t.missing("No BreadcrumbList on any deeper page", bare);
      return verdict({
        errors,
        concerns: bare.map((u) => `${u}: no BreadcrumbList`),
        ok: "BreadcrumbList on every deeper page",
      });
    },
  },
  "internal-linking": {
    auto: "partial",
    left: "Run a full crawl for orphan pages; this looked at a sample.",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const own = p
          .$("a[href]")
          .toArray()
          .filter((a) => {
            const u = p.resolve(a.attribs.href);
            return u && new URL(u).origin === ctx.origin;
          });
        return own.length < 2
          ? "is a near dead end (fewer than two internal links)"
          : null;
      });
      const broken = ctx.broken.map((b) => `Linked, but ${answers(b.url, b)}`);
      return verdict({
        errors: [...broken, ...errors],
        ok: "Sampled pages link onward, and the links work",
      });
    },
  },
  "server-side-rendering": {
    auto: "partial",
    left: "Compare the raw HTML with the rendered page for missing content.",
    run(ctx) {
      const words = (p) => {
        const body = p.$("body").clone();
        body.find("script,style,noscript,template").remove();
        return body.text().replace(/\s+/g, " ").trim().length;
      };
      const thin = perPage(ctx, (p) =>
        words(p) < 200
          ? `raw HTML holds only ${words(p)} characters of text`
          : null,
      );
      const rendered = ctx.browser?.facts?.text;
      const raw = words(ctx.home);
      if (rendered > 500 && raw < rendered * 0.4)
        return fail(
          `The home page's HTML holds ${raw} characters of text; the rendered page shows ${rendered}`,
          thin,
        );
      return thin.length
        ? warn(thin[0], thin.slice(1))
        : pass("Main content is in the HTML the server returns");
    },
  },
  "url-structure": {
    auto: "partial",
    left: "Judge whether slugs are descriptive.",
    run(ctx) {
      const urls = [
        ...new Set([
          ...ctx.pages.map((p) => p.url),
          ...(ctx.sitemap?.urls ?? [])
            .filter((u) => URL.canParse(u))
            .slice(0, 2000),
        ]),
      ].map((u) => new URL(u));
      const find = (test) => urls.filter(test).map((u) => u.href);
      const problems = [
        ["with capitals", find((u) => /[A-Z]/.test(decodeURI2(u.pathname)))],
        ["with underscores", find((u) => u.pathname.includes("_"))],
        ["with spaces", find((u) => /%20|\+/.test(u.pathname))],
        ["with a query string", find((u) => u.search)],
        [
          "more than four levels deep",
          find((u) => u.pathname.split("/").filter(Boolean).length > 4),
        ],
      ].filter(([, list]) => list.length);
      const paths = urls.filter(
        (u) => u.pathname !== "/" && !/\.\w+$/.test(u.pathname),
      );
      const slashed = paths.filter((u) => u.pathname.endsWith("/")).length;
      if (slashed && slashed < paths.length)
        problems.push([
          "in two trailing-slash styles",
          paths.slice(0, 2).map((u) => u.href),
        ]);
      return verdict({
        concerns: problems.map(
          ([what, list]) =>
            `${count(list.length, "URL")} ${what}, e.g. ${list[0]}`,
        ),
        ok: `${count(urls.length, "URL")} checked: lowercase, hyphenated, shallow`,
      });
    },
  },
  indexnow: {
    auto: "manual",
    left: "The key file's name is secret by design. Check that publishing pings IndexNow and that the key file loads.",
  },
};

// Percent-encoded bytes are upper-case hex; they are not capitals in the URL.
function decodeURI2(path) {
  return path.replace(/%[\dA-F]{2}/gi, "");
}
