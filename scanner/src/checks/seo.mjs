import { describeBroken } from "../crawl.mjs";
import { robotsAllows } from "../parse.mjs";
import {
  NO_BROWSER,
  answers,
  count,
  fail,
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

const plain = (s) =>
  String(s)
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .trim()
    .toLowerCase();

/** The facts a reader has to be able to see for themselves. */
function visibleFacts(node) {
  const types = typesOf(node).join(" ");
  const facts = [];
  const add = (key, value) => {
    if (typeof value === "string" || typeof value === "number")
      facts.push([key, String(value).replace(/<[^>]+>/g, "")]);
  };
  if (/Article|BlogPosting/.test(types)) add("headline", node.headline);
  if (/^(Product|Event|Recipe|Course|JobPosting)$/.test(types)) {
    add("name", node.name ?? node.title);
    const offer = [node.offers ?? []].flat()[0];
    const price = offer?.price ?? offer?.lowPrice;
    // 49.00 may be shown as 49, 49,00 or 49.-, so the whole part is enough.
    if (price != null) add("price", String(price).split(/[.,]/)[0]);
  }
  if (/FAQPage/.test(types))
    for (const q of [node.mainEntity ?? []].flat().slice(0, 5))
      add("question", q?.name);
  return facts;
}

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
      if (/\b(noindex|none)\b/.test(robotsOf(ctx.home)))
        return fail(`The home page is noindex ("${robotsOf(ctx.home)}")`);
      const listed = new Set(ctx.sitemap?.urls ?? []);
      const hidden = ctx.crawl.pages.filter((p) => p.noindex);
      const errors = perPage(ctx, (p) => {
        const tag = p.meta("robots")?.toLowerCase();
        return tag && /\bnoindex\b/.test(tag) && /(^|[\s,])index\b/.test(tag)
          ? `contradictory directives "${tag}"`
          : null;
      });
      errors.push(
        ...hidden
          .filter((p) => listed.has(p.url))
          .map((p) => `${p.url} is in the sitemap, but noindex`),
      );
      const fine = hidden.filter((p) => !listed.has(p.url));
      return verdict({
        errors,
        ok: `${count(ctx.crawl.pages.length - hidden.length, "page")} may be indexed${fine.length ? `; ${count(fine.length, "page is", "pages are")} noindex, such as ${fine[0].url}` : ""}`,
      });
    },
  },
  redirects: {
    auto: "full",
    async run(ctx) {
      const errors = [];
      const concerns = [];
      const seen = new Set();
      for (const { from, res } of ctx.redirected) {
        if (seen.has(from)) continue;
        seen.add(from);
        const source = [...(ctx.crawl.inlinks.get(from) ?? [])][0];
        const where = source ? ` (linked from ${source})` : "";
        if (/redirect/i.test(res.error ?? ""))
          errors.push(`${from}: ${res.error}${where}`);
        else if (res.hops.length > 1)
          concerns.push(`${from} takes ${res.hops.length} redirects${where}`);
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
      const old = (ctx.history?.checked ?? []).filter((o) => o.hops.length);
      for (const o of old) {
        if (/redirect/i.test(o.error ?? ""))
          errors.push(`${o.url}: ${o.error}`);
        else if (o.hops.length > 1)
          concerns.push(`Old URL ${o.url} takes ${o.hops.length} redirects`);
        else if ([302, 303, 307].includes(o.hops[0]))
          concerns.push(
            `Old URL ${o.url} redirects with a temporary ${o.hops[0]}`,
          );
      }
      // Sending every retired page home is a soft 404 with extra steps.
      const home = old.filter(
        (o) => o.end === ctx.home.url && o.url !== ctx.home.url,
      );
      if (home.length > 2)
        concerns.push(
          `${count(home.length, "old URL")} redirect to the home page instead of a replacement, e.g. ${home[0].url}`,
        );
      return leaving(
        verdict({
          errors,
          concerns,
          ok: `No chains or loops${old.length ? `; ${count(old.length, "old URL")} redirect cleanly` : ""}`,
        }),
        !ctx.history?.checked &&
          "Check that known old URLs redirect to their replacements.",
      );
    },
  },
  "robots-txt": {
    auto: "full",
    note: "Only you know which parts you want crawled.",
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
      else {
        const closed = (ctx.sitemap?.urls ?? [])
          .filter((u) => URL.canParse(u) && new URL(u).origin === ctx.origin)
          .filter((u) => !robotsAllows(ctx.robots, "*", new URL(u).pathname));
        if (closed.length)
          errors.push(
            `${count(closed.length, "URL")} in the sitemap may not be crawled, e.g. ${closed[0]}`,
          );
      }
      const needed = [...ctx.stylesheets, ...ctx.scripts]
        .map((a) => a.url)
        .filter(
          (u) =>
            new URL(u).origin === ctx.origin &&
            !robotsAllows(ctx.robots, "*", new URL(u).pathname),
        );
      if (needed.length && !errors.length)
        errors.push(
          `Crawlers may not load ${count(needed.length, "stylesheet or script", "stylesheets and scripts")} that pages need, e.g. ${needed[0]}`,
        );
      return verdict({
        errors,
        concerns: [
          !/^text\/plain/i.test(type) && `Served as "${type}", not text/plain`,
          !ctx.robots.sitemaps.length && "No Sitemap: line",
          ctx.robots.orphans.length &&
            `Rules outside any User-agent group: ${ctx.robots.orphans[0]}`,
        ].filter(Boolean),
        ok: `Valid, with ${count(ctx.robots.groups.length, "group")} and a Sitemap line, and nothing in the sitemap is blocked`,
      });
    },
  },
  "xml-sitemaps": {
    auto: "full",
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
      const all =
        ctx.crawl.complete && s.childResults.length === s.children.length;
      if (all) {
        const listed = new Set(s.urls);
        const gone = ctx.crawl.pages.filter(
          (p) =>
            !listed.has(p.url) &&
            !p.noindex &&
            (!p.canonical || p.canonical === p.url),
        );
        concerns.push(
          ...gone.map((p) => `${p.url} can be indexed, but is not listed`),
        );
      }
      for (const b of ctx.crawl.broken.filter((b) => b.inSitemap))
        errors.push(`Listed, but ${answers(b.url, b)}`);
      const units = s.isIndex ? s.childResults : [s];
      if (units.some((u) => u.urls.length > 50000))
        errors.push("A sitemap file lists more than 50,000 URLs");
      return leaving(
        verdict({
          errors: [...new Set(errors)],
          concerns,
          unsure,
          ok: `${s.url} lists ${count(s.urls.length, "URL")}${s.children.length > 10 ? " in the first ten files" : ""}`,
        }),
        !all &&
          `Check that the sitemap lists everything it should. ${ctx.crawl.stopped}`,
      );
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
    auto: "full",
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
    auto: "full",
    run(ctx, t) {
      const basics = structuredData(ctx, t);
      if (basics.result !== "pass") return basics;
      const wrong = perPage(ctx, (p) => {
        const shown = plain(`${p.dom("body").text()} ${p.dom("title").text()}`);
        return jsonLd(p).nodes.flatMap((n) =>
          visibleFacts(n)
            .filter(([, value]) => !shown.includes(plain(value)))
            .map(([key, value]) => `${key} "${value}" is not on the page`),
        );
      });
      return verdict({
        concerns: wrong,
        ok: `${basics.message}; names, headlines and prices match the page`,
      });
    },
  },
  breadcrumbs: {
    auto: "full",
    run(ctx, t) {
      const deep = ctx.pages.filter(
        (p) => new URL(p.url).pathname.split("/").filter(Boolean).length > 1,
      );
      if (!deep.length)
        return na("No scanned page is deep enough to need a trail");
      const errors = [];
      const concerns = [];
      const bare = [];
      const same = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
      for (const p of deep) {
        const list = jsonLd(p).nodes.filter((n) =>
          typesOf(n).includes("BreadcrumbList"),
        );
        const trail = p
          .dom(
            'nav[aria-label*="readcrumb" i],[class*="breadcrumb" i],nav[aria-label*="kruimel" i],[role=navigation][aria-label*="readcrumb" i]',
          )
          .first();
        if (!list.length && !trail.length) bare.push(p.url);
        else if (!list.length) concerns.push(`${p.url}: no BreadcrumbList`);
        else if (!trail.length)
          concerns.push(
            `${p.url}: BreadcrumbList in the markup, but no visible trail was recognised`,
          );
        for (const b of list) {
          const items = [b.itemListElement ?? []].flat();
          if (!items.length) errors.push(`${p.url}: BreadcrumbList is empty`);
          else if (items.some((i, n) => Number(i.position) !== n + 1))
            errors.push(`${p.url}: BreadcrumbList positions are not 1, 2, 3…`);
          if (!trail.length) continue;
          const shown = same(trail.text());
          const gone = items
            .map((i) => i.name ?? i.item?.name)
            .filter((n) => typeof n === "string" && !shown.includes(same(n)));
          if (gone.length > 1)
            errors.push(
              `${p.url}: the visible trail lacks "${gone.join('", "')}"`,
            );
        }
        const last = trail.find("a[href]").last();
        if (
          last.length &&
          last.attr("aria-current") === undefined &&
          p.resolve(last.attr("href"))?.split("#")[0] === p.url
        )
          concerns.push(`${p.url}: the current page links to itself`);
      }
      if (bare.length === deep.length)
        return t.missing("No breadcrumbs on any deeper page", bare);
      return verdict({
        errors,
        concerns: [...concerns, ...bare.map((u) => `${u}: no breadcrumbs`)],
        ok: "A visible trail with matching markup on every deeper page",
      });
    },
  },
  "internal-linking": {
    auto: "full",
    run(ctx) {
      const { pages, broken, inlinks, complete } = ctx.crawl;
      const inside = (links) =>
        links.filter((l) => URL.canParse(l) && new URL(l).origin === ctx.origin)
          .length;
      // Links added by scripts are no help to crawlers, but no dead end either;
      // "server-side-rendering" reports those.
      const shown = new Map(
        ctx.pages.map((p) => [
          p.url,
          p
            .dom("a[href]")
            .toArray()
            .map((el) => p.resolve(el.attribs.href)),
        ]),
      );
      const dead = pages
        .filter(
          (p) =>
            inside(p.links) < 2 &&
            (shown.has(p.url)
              ? inside(shown.get(p.url)) < 2
              : !ctx.rendered.length),
        )
        .map((p) => `${p.url}: near dead end (fewer than two internal links)`);
      const listed = (ctx.sitemap?.urls ?? []).filter(
        (u) => URL.canParse(u) && new URL(u).origin === ctx.origin,
      );
      // Client-rendered links are invisible to the crawl, so a site without any
      // would look like nothing but orphans.
      const linked = pages.some((p) => p.links.length > 2);
      const orphans =
        complete && linked
          ? listed.filter((u) => u !== ctx.home.url && !inlinks.has(u))
          : [];
      return leaving(
        verdict({
          errors: [
            ...ctx.broken
              .filter((b) => !broken.some((x) => x.url === b.url))
              .map((b) => `Linked, but ${answers(b.url, b)}`),
            ...broken
              .filter((b) => b.from.length)
              .map((b) => `Dead link: ${describeBroken(b)}`),
            ...dead,
          ],
          concerns: orphans.map(
            (u) => `${u} is in the sitemap, but no page links to it`,
          ),
          ok: `${count(pages.length, "page")} crawled: links work${complete ? ", and nothing in the sitemap is orphaned" : ""}`,
        }),
        !complete && `Look for pages nothing links to. ${ctx.crawl.stopped}`,
      );
    },
  },
  "server-side-rendering": {
    auto: "full",
    run(ctx) {
      const raw = (p) => {
        const body = p.$("body").clone();
        body.find("script,style,noscript,template").remove();
        return body.text().replace(/\s+/g, " ").trim();
      };
      const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
      const errors = [];
      const concerns = [];
      const visits = new Map(
        (ctx.browser?.visits ?? []).map((v) => [v.url, v.text]),
      );
      for (const p of ctx.pages) {
        const text = raw(p);
        const shown = words(visits.get(p.url) ?? "");
        if (shown.length > 80) {
          const sent = new Set(words(text));
          const gone = shown.filter((w) => !sent.has(w)).length / shown.length;
          const line = `${p.url}: ${Math.round(gone * 100)}% of the text only appears after JavaScript runs`;
          if (gone > 0.5) errors.push(line);
          else if (gone > 0.2) concerns.push(line);
        } else if (text.length < 200)
          concerns.push(
            `${p.url}: raw HTML holds only ${text.length} characters of text`,
          );
      }
      return leaving(
        verdict({
          errors,
          concerns,
          ok: "The text visitors see is in the HTML the server returns",
        }),
        !ctx.browser?.visits && NO_BROWSER,
      );
    },
  },
  "url-structure": {
    auto: "full",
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
        [
          "with only a number or code to go by",
          find((u) => {
            const last = u.pathname.split("/").filter(Boolean).at(-1) ?? "";
            return /^(\d{5,}|(?=.*\d)[\da-f]{8,}|[\da-f-]{36})(\.\w+)?$/i.test(
              last,
            );
          }),
        ],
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
