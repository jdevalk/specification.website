import { languageTagProblem } from "../parse.mjs";
import * as cheerio from "cheerio";
import {
  answers,
  count,
  fail,
  feature,
  na,
  pass,
  perPage,
  probe,
  trouble,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const FEED = /^application\/(rss\+xml|atom\+xml|feed\+json|json)$/i;

export function feedsOf(ctx) {
  const seen = new Map();
  for (const p of ctx.pages)
    for (const l of p.rel("alternate"))
      if (FEED.test(l.params.type ?? "") && !seen.has(l.href))
        seen.set(l.href, l);
  return [...seen.values()];
}

export const langCheck = (ctx) => {
  const errors = perPage(ctx, (p) => {
    const lang = p.$("html").attr("lang");
    if (lang === undefined) return "<html> has no lang attribute";
    const problem = languageTagProblem(lang);
    return problem && `lang ${problem}`;
  });
  return verdict({
    errors,
    ok: `Valid lang on ${count(ctx.pages.length, "page")} (home: ${ctx.home.$("html").attr("lang")})`,
  });
};

async function feedDocuments(ctx) {
  return Promise.all(
    feedsOf(ctx)
      .slice(0, 5)
      .map(async (l) => ({ link: l, res: await ctx.http.follow(l.href) })),
  );
}

export default {
  doctype: {
    auto: "full",
    run(ctx) {
      const pages = [...ctx.pages, ctx.missingPage].filter(Boolean);
      const errors = pages
        .filter(
          (p) =>
            !/^\uFEFF?\s*(<!--[\s\S]{0,2000}?-->\s*)*<!doctype\s+html/i.test(
              p.html,
            ),
        )
        .map((p) => `${p.url}: does not start with <!doctype html>`);
      if (ctx.browser?.facts?.compatMode === "BackCompat")
        errors.push(`${ctx.home.url}: renders in quirks mode`);
      return verdict({
        errors,
        ok: `<!doctype html> on ${count(pages.length, "page")}, error page included`,
      });
    },
  },
  "html-lang": {
    auto: "partial",
    left: "Confirm the declared language is the one the content is written in.",
    run: langCheck,
  },
  "meta-charset": {
    auto: "full",
    run(ctx) {
      const errors = [];
      const concerns = [];
      for (const p of ctx.pages) {
        const header = p.headers["content-type"]?.match(
          /charset\s*=\s*"?([\w-]+)/i,
        )?.[1];
        const head = p.body.subarray(0, 1024).toString("latin1");
        const inHead = head.match(
          /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i,
        )?.[1];
        const anywhere = p.html.match(
          /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i,
        )?.[1];
        const used = header ?? inHead;
        if (used && !/^utf-?8$/i.test(used))
          errors.push(`${p.url}: declares ${used}, not UTF-8`);
        else if (!used && !anywhere)
          errors.push(`${p.url}: declares no character encoding`);
        else if (!inHead && anywhere)
          errors.push(`${p.url}: <meta charset> is past the first 1024 bytes`);
        else if (!inHead)
          concerns.push(`${p.url}: UTF-8 is only declared in the HTTP header`);
      }
      return verdict({
        errors,
        concerns,
        ok: "UTF-8 is declared in the first 1024 bytes of every page",
      });
    },
  },
  "meta-viewport": {
    auto: "full",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const v = p.meta("viewport")?.toLowerCase();
        if (!v) return "no viewport meta tag";
        const out = [];
        if (!/width\s*=\s*device-width/.test(v))
          out.push(`viewport lacks width=device-width ("${v}")`);
        if (/user-scalable\s*=\s*(no|0)\b/.test(v))
          out.push("viewport disables zooming (user-scalable=no)");
        const max = parseFloat(v.match(/maximum-scale\s*=\s*([\d.]+)/)?.[1]);
        if (max < 5) out.push(`viewport limits zooming (maximum-scale=${max})`);
        return out;
      });
      const m = ctx.browser?.mobile;
      const concerns =
        m && m.layoutWidth > m.viewport + 1
          ? [
              `${ctx.home.url}: content is ${m.layoutWidth}px wide on a ${m.viewport}px phone`,
            ]
          : [];
      return verdict({
        errors,
        concerns,
        ok: "Responsive viewport, zoom allowed",
      });
    },
  },
  title: {
    auto: "partial",
    left: "Judge whether each title describes its page.",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        // SVG has its own <title>; only the document's counts.
        const titles = p.$("head > title");
        if (!titles.length) return "no <title> in <head>";
        if (titles.length > 1) return `${titles.length} <title> elements`;
        return titles.text().trim() ? null : "<title> is empty";
      });
      const seen = new Map();
      for (const p of ctx.pages) {
        const t = p.$("head > title").first().text().trim();
        if (t) seen.set(t, [...(seen.get(t) ?? []), p.url]);
      }
      const concerns = [...seen]
        .filter(([, urls]) => urls.length > 1)
        .map(([t, urls]) => `"${t}" is shared by ${urls.join(", ")}`);
      return verdict({
        errors,
        concerns,
        ok: `One unique, non-empty <title> on each of ${count(ctx.pages.length, "page")}`,
      });
    },
  },
  "meta-description": {
    auto: "partial",
    left: "Judge whether each description is a useful summary.",
    run(ctx, t) {
      const absent = perPage(ctx, (p) =>
        p.meta("description") ? null : "no meta description",
      );
      if (absent.length) return t.missing(absent[0], absent.slice(1));
      const seen = new Map();
      for (const p of ctx.pages)
        seen.set(p.meta("description"), [
          ...(seen.get(p.meta("description")) ?? []),
          p.url,
        ]);
      return verdict({
        concerns: [...seen.values()]
          .filter((u) => u.length > 1)
          .map((u) => `The same description is used on ${u.join(", ")}`),
        ok: `Unique description on each of ${count(ctx.pages.length, "page")}`,
      });
    },
  },
  "canonical-url": {
    auto: "partial",
    left: "Confirm each canonical is the URL you want indexed.",
    async run(ctx, t) {
      const errors = [];
      const unsure = [];
      const absent = [];
      for (const p of ctx.pages) {
        const links = p.rel("canonical");
        const targets = new Set(links.map((l) => l.href));
        if (!links.length) absent.push(`${p.url}: no canonical`);
        else if (targets.size > 1)
          errors.push(
            `${p.url}: conflicting canonicals ${[...targets].join(" and ")}`,
          );
        else {
          const raw = p.$('link[rel="canonical"]').attr("href");
          if (raw && !URL.canParse(raw))
            errors.push(`${p.url}: canonical is not absolute (${raw})`);
          const [target] = targets;
          const res = await ctx.http.get(target);
          const problem = trouble(res);
          if (problem)
            (problem === "broken" ? errors : unsure).push(
              `${p.url}: canonical ${answers(target, res)}`,
            );
        }
      }
      if (absent.length && !errors.length)
        return t.missing(absent[0], absent.slice(1));
      return verdict({
        errors: [...errors, ...absent],
        unsure,
        ok: `Every page has one canonical that answers 200`,
      });
    },
  },
  "open-graph": {
    auto: "partial",
    left: "Preview a shared link to check that the image and text read well.",
    async run(ctx, t) {
      const required = [
        "og:title",
        "og:description",
        "og:image",
        "og:url",
        "og:type",
      ];
      const absent = perPage(ctx, (p) => {
        const gone = required.filter((n) => !p.meta(n));
        return gone.length ? `missing ${gone.join(", ")}` : null;
      });
      if (absent.length) return t.missing(absent[0], absent.slice(1));
      const images = [...new Set(ctx.pages.map((p) => p.meta("og:image")))];
      const { errors, unsure } = await probe(
        ctx,
        images.filter((src) => URL.canParse(src)),
        {
          judge: (res, src) =>
            /^image\//.test(res.headers["content-type"] ?? "")
              ? null
              : `og:image ${src} is ${res.headers["content-type"]}, not an image`,
        },
      );
      for (const src of images.filter((s) => !URL.canParse(s)))
        errors.push(`og:image is not an absolute URL: ${src}`);
      return verdict({
        errors,
        unsure,
        ok: "All five core tags on every page, and the images load",
      });
    },
  },
  favicons: {
    auto: "partial",
    left: "Look at the icon at 16×16 in a light and a dark browser theme.",
    async run(ctx, t) {
      const icons = ctx.home.rel("icon");
      const touch = ctx.home.rel("apple-touch-icon");
      const ico = await ctx.follow("/favicon.ico");
      const hasIco =
        ico.status === 200 && !/text\/html/.test(ico.headers["content-type"]);
      if (!icons.length && !hasIco)
        return t.missing("No <link rel=icon> and no /favicon.ico");
      const { errors, unsure } = await probe(
        ctx,
        [...icons, ...touch]
          .map((i) => i.href)
          .filter((h) => !h.startsWith("data:")),
      );
      const concerns = [
        !hasIco && "No /favicon.ico",
        !icons.some(
          (i) => /svg/.test(i.params.type ?? "") || /\.svg\b/.test(i.href),
        ) && "No SVG favicon",
        !touch.length && "No apple-touch-icon",
      ].filter(Boolean);
      return verdict({
        errors,
        concerns,
        unsure,
        ok: "SVG, ICO and touch icons all load",
      });
    },
  },
  "color-scheme": {
    auto: "partial",
    left: "Toggle dark mode and check for a white flash on load.",
    run(ctx, t) {
      const meta = ctx.home.meta("color-scheme");
      const css = /(^|[;{\s])color-scheme\s*:/.test(ctx.css);
      if (meta) return pass(`<meta name="color-scheme" content="${meta}">`);
      if (css)
        return warn(
          "color-scheme is set in CSS only, so the first paint can still flash white",
        );
      return t.missing("No color-scheme declared in HTML or CSS");
    },
  },
  "theme-color": {
    auto: "full",
    run(ctx, t) {
      const tags = ctx.home.$('meta[name="theme-color"]').toArray();
      if (!tags.length) return t.missing("No theme-color meta tag");
      if (tags.every((el) => !el.attribs.content?.trim()))
        return fail("theme-color is empty");
      return tags.length === 1 &&
        /prefers-color-scheme\s*:\s*dark/.test(ctx.css)
        ? warn("The site has a dark mode but only one theme-color")
        : pass(
            tags
              .map((el) =>
                [el.attribs.content, el.attribs.media]
                  .filter(Boolean)
                  .join(" "),
              )
              .join(", "),
          );
    },
  },
  "text-wrap": {
    auto: "partial",
    left: "Look at wrapped headings at several widths.",
    run: (ctx, t) =>
      /text-wrap(-style)?\s*:\s*(balance|pretty)/.test(ctx.css)
        ? pass("text-wrap: balance or pretty is in use")
        : t.missing("No text-wrap: balance or pretty in the CSS"),
  },
  "feed-discovery": {
    auto: "partial",
    left: "If the site publishes a feed that is not announced here, announce it.",
    async run(ctx) {
      const feeds = await feedDocuments(ctx);
      if (!feeds.length) {
        for (const guess of ["/feed", "/rss.xml", "/feed.xml", "/atom.xml"]) {
          const res = await ctx.follow(guess);
          if (
            res.status === 200 &&
            /<(rss|feed)\b/.test(res.text.slice(0, 1000))
          )
            return fail(`${res.url} is a feed, but no page links to it`);
        }
        return na("No feed announced, and none at the usual paths");
      }
      const by = (kind) =>
        feeds
          .filter((f) => trouble(f.res) === kind)
          .map((f) => answers(f.link.href, f.res));
      const concerns = feeds
        .filter((f) => !f.link.params.title)
        .map((f) => `${f.link.href} is announced without a title`);
      return verdict({
        errors: by("broken"),
        concerns,
        unsure: by("unsure"),
        ok: `${count(feeds.length, "feed")} announced and reachable`,
      });
    },
  },
  "feed-hygiene": {
    auto: "partial",
    left: "Confirm GUIDs stay the same from one build to the next.",
    async run(ctx) {
      const feeds = (await feedDocuments(ctx)).filter(
        (f) => f.res.status === 200,
      );
      if (!feeds.length) return na("No feed to check");
      const errors = [];
      const concerns = [];
      for (const { link, res } of feeds) {
        const say = (list, m) => list.push(`${link.href}: ${m}`);
        if (/json/i.test(link.params.type ?? "")) {
          try {
            const feed = JSON.parse(res.text);
            if (!/jsonfeed\.org\/version/.test(feed.version ?? "")) continue;
            if (feed.items?.some((i) => !i.id))
              say(errors, "items without an id");
            if (!feed.feed_url) say(concerns, "no feed_url");
          } catch {
            say(errors, "is not valid JSON");
          }
          continue;
        }
        const $ = cheerio.load(res.text, { xml: true });
        const isAtom = $("feed").length > 0;
        if (!isAtom && !$("rss > channel").length) {
          say(errors, "is not RSS or Atom");
          continue;
        }
        const items = $(isAtom ? "feed > entry" : "channel > item").toArray();
        const ids = items.map((i) =>
          $(i)
            .children(isAtom ? "id" : "guid")
            .text()
            .trim(),
        );
        if (ids.some((i) => !i)) say(errors, "items without a stable id");
        if (new Set(ids).size < ids.length) say(errors, "duplicate item ids");
        const self = $(
          isAtom
            ? 'feed > link[rel="self"]'
            : 'channel > atom\\:link[rel="self"]',
        ).attr("href");
        if (!self) say(concerns, "no rel=self link");
        else if (!ctx.isLocal && self !== res.url)
          say(concerns, `rel=self says ${self}`);
        const date = isAtom ? "updated" : "pubDate";
        if (items.some((i) => isNaN(Date.parse($(i).children(date).text()))))
          say(concerns, `items without a valid ${date}`);
      }
      return verdict({
        errors,
        concerns,
        ok: `${count(feeds.length, "feed")} well-formed, with stable ids and a self link`,
      });
    },
  },
  websub: {
    auto: "partial",
    left: "Publish something and confirm the hub delivers it.",
    async run(ctx) {
      const feeds = (await feedDocuments(ctx)).filter(
        (f) => f.res.status === 200 && !/json/i.test(f.link.params.type ?? ""),
      );
      const { parseLinkHeader } = await import("../parse.mjs");
      const hubs = feeds.filter(
        ({ res }) =>
          parseLinkHeader(res.headers.link).some((l) =>
            l.rel.includes("hub"),
          ) || /<(atom:)?link[^>]+rel=["']hub["']/.test(res.text),
      );
      if (!hubs.length) return na("No WebSub hub advertised");
      const noSelf = hubs.filter(
        ({ res }) =>
          !parseLinkHeader(res.headers.link).some((l) =>
            l.rel.includes("self"),
          ) && !/<(atom:)?link[^>]+rel=["']self["']/.test(res.text),
      );
      return verdict({
        errors: noSelf.map((f) => `${f.link.href} has rel=hub but no rel=self`),
        ok: "Hub and self links are both present",
      });
    },
  },
  "for-sale-dns": {
    auto: "full",
    needs: "dns",
    async run(ctx) {
      const zone = await ctx.dns.zone(ctx.host);
      const res = zone && (await ctx.dns.query(`_for-sale.${zone}`, "TXT"));
      if (!res) return unknown("DNS lookup failed");
      if (!res.records.length)
        return na("Not advertised as for sale, which is right for a live site");
      const bad = res.records.filter((r) => !/^"?v=FORSALE1;/.test(r));
      return bad.length
        ? fail("The _for-sale record does not start with v=FORSALE1;", bad)
        : pass(`Advertised for sale at _for-sale.${zone}`);
    },
  },
  "anchor-positioning": {
    auto: "partial",
    left: "Check that anchored menus still work without support.",
    run: feature(
      "css",
      /(position-anchor|anchor-name)\s*:/,
      "CSS anchor positioning",
    ),
  },
  "container-queries": {
    auto: "partial",
    left: "Resize the containers and check each breakpoint.",
    run: feature("css", /@container\b/, "Container queries"),
  },
  "customizable-select": {
    auto: "partial",
    left: "Complete a form with the plain select, keyboard only.",
    run: feature(
      "css",
      /appearance\s*:\s*base-select/,
      "appearance: base-select",
    ),
  },
  "dialog-element": {
    auto: "partial",
    left: "Open each dialog by keyboard; check focus moves in, stays in, and returns.",
    run(ctx) {
      const native = ctx.pages.some((p) => p.$("dialog").length);
      const fake = perPage(ctx, (p) =>
        p
          .$('[role="dialog"], [role="alertdialog"]')
          .toArray()
          .filter((el) => el.name !== "dialog")
          .map(
            (el) =>
              `<${el.name} role="${el.attribs.role}"> instead of <dialog>`,
          ),
      );
      if (fake.length) return warn(fake[0], fake.slice(1));
      return native
        ? pass("Native <dialog> is in use")
        : na("No dialogs found");
    },
  },
  "popover-api": {
    auto: "partial",
    left: "Check that Escape and an outside click close each popover.",
    run: (ctx) =>
      ctx.pages.some((p) => p.$("[popover]").length)
        ? pass("The popover attribute is in use")
        : na("No popovers found"),
  },
  "invoker-commands": {
    auto: "partial",
    left: "Activate each command button by keyboard.",
    run(ctx) {
      const errors = perPage(ctx, (p) =>
        p
          .$("button[commandfor]")
          .toArray()
          .filter(
            (el) =>
              !el.attribs.command ||
              !p.$("[id]").is((_, n) => n.attribs.id === el.attribs.commandfor),
          )
          .map(
            (el) =>
              `commandfor="${el.attribs.commandfor}" has no command or no target`,
          ),
      );
      if (errors.length) return fail(errors[0], errors.slice(1));
      return ctx.pages.some((p) => p.$("button[commandfor]").length)
        ? pass("Invoker commands point at real targets")
        : na("Invoker commands are not used");
    },
  },
  "built-in-ai": {
    auto: "partial",
    left: "Check the fallback on a browser without the APIs.",
    run: (ctx) =>
      /\b(LanguageModel|Summarizer|LanguageDetector|Translator)\s*\.\s*create\s*\(/.test(
        ctx.js,
      )
        ? /\.availability\s*\(/.test(ctx.js)
          ? pass("Built-in AI is used behind an availability() check")
          : fail("Built-in AI is used without calling availability() first")
        : na("Built-in AI APIs are not used"),
  },
};
