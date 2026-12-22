import { languageTagProblem } from "../parse.mjs";
import * as cheerio from "cheerio";
import { triggersOf, unopened } from "./accessibility.mjs";
import { languageName, matchesGuess } from "../language.mjs";
import {
  NO_BROWSER,
  answers,
  count,
  fail,
  feature,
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
  const checked = ctx.crawl.pages.filter((p) => p.guess && p.lang);
  for (const p of checked)
    if (matchesGuess(p.guess, p.lang) === false)
      errors.push(
        `${p.url}: declared as ${p.lang}, but reads like ${languageName(p.guess.langs)}`,
      );
  const home = ctx.crawl.byUrl.get(ctx.home.url);
  return leaving(
    verdict({
      errors,
      ok: `Valid lang on ${count(ctx.pages.length, "page")} (home: ${ctx.home.$("html").attr("lang")})${checked.length ? `; the text matches on ${count(checked.length, "page")}` : ""}`,
    }),
    !checked.some((p) => matchesGuess(p.guess, p.lang) !== null) &&
      `Confirm the content is in "${home?.lang}"; the scanner could not tell from the text.`,
  );
};

/** Values used by more than one indexable page that is its own canonical. */
const shared = (ctx, key) => {
  const seen = new Map();
  for (const p of ctx.crawl.pages) {
    if (!p[key] || p.noindex) continue;
    if (p.canonical && p.canonical !== p.url) continue;
    seen.set(p[key], [...(seen.get(p[key]) ?? []), p.url]);
  }
  return [...seen].filter(([, urls]) => urls.length > 1);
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
    auto: "full",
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
      const more = ctx.crawl.pages.filter(
        (c) => !c.title && !ctx.pages.some((p) => p.url === c.url),
      );
      errors.push(...more.map((c) => `${c.url}: <title> is empty or missing`));
      return verdict({
        errors,
        concerns: shared(ctx, "title").map(
          ([t, urls]) => `"${t}" is shared by ${urls.slice(0, 3).join(", ")}`,
        ),
        ok: `A unique, non-empty <title> on each of ${count(ctx.crawl.pages.length, "page")}`,
      });
    },
  },
  "meta-description": {
    auto: "partial",
    left: "Judge whether each description is a useful summary.",
    run(ctx, t) {
      const absent = ctx.crawl.pages
        .filter((p) => !p.description && !p.noindex)
        .map((p) => `${p.url}: no meta description`);
      if (absent.length) return t.missing(absent[0], absent.slice(1));
      return verdict({
        concerns: shared(ctx, "description").map(
          ([, urls]) =>
            `The same description is used on ${urls.slice(0, 3).join(", ")}`,
        ),
        ok: `A unique description on each of ${count(ctx.crawl.pages.length, "page")}`,
      });
    },
  },
  "canonical-url": {
    auto: "full",
    async run(ctx, t) {
      const errors = [];
      const concerns = [];
      const unsure = [];
      const absent = [];
      for (const p of ctx.pages) {
        const links = p.rel("canonical");
        const targets = new Set(links.map((l) => l.href));
        if (targets.size > 1)
          errors.push(
            `${p.url}: conflicting canonicals ${[...targets].join(" and ")}`,
          );
        const raw = p.$('link[rel="canonical"]').attr("href");
        if (raw && !URL.canParse(raw))
          errors.push(`${p.url}: canonical is not absolute (${raw})`);
      }
      const listed = new Set(ctx.sitemap?.urls ?? []);
      const outside = new Map();
      for (const p of ctx.crawl.pages) {
        if (p.noindex) continue;
        if (!p.canonical) {
          absent.push(`${p.url}: no canonical`);
          continue;
        }
        if (p.canonical === p.url) continue;
        if (listed.has(p.url))
          concerns.push(
            `${p.url} is in the sitemap, but names ${p.canonical} as canonical`,
          );
        const target = ctx.crawl.byUrl.get(p.canonical);
        if (!target) outside.set(p.canonical, p.url);
        else if (target.noindex)
          errors.push(`${p.url}: canonical ${target.url} is noindex`);
        else if (target.canonical && target.canonical !== target.url)
          errors.push(
            `${p.url}: canonical ${target.url} names yet another, ${target.canonical}`,
          );
      }
      for (const [target, from] of [...outside].slice(0, 10)) {
        const res = await ctx.http.get(target);
        const problem = trouble(res);
        if (problem)
          (problem === "broken" || (res.status >= 300 && res.status < 400)
            ? errors
            : unsure
          ).push(`${from}: canonical ${answers(target, res)}`);
      }
      // Everything pointing home is a template mistake that hides a whole site.
      const home = ctx.crawl.pages.filter(
        (p) => p.url !== ctx.home.url && p.canonical === ctx.home.url,
      );
      if (home.length > 2)
        errors.unshift(
          `${count(home.length, "page")} name the home page as canonical, e.g. ${home[0].url}`,
        );
      if (absent.length && !errors.length)
        return t.missing(absent[0], absent.slice(1));
      return verdict({
        errors: [...errors, ...absent],
        concerns,
        unsure,
        ok: `One consistent canonical on each of ${count(ctx.crawl.pages.length, "page")}`,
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
    auto: "full",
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
      const seen = ctx.browser?.images?.icons ?? [];
      // An SVG can adapt to a dark theme, which a flat rendering cannot show.
      const vanishing = seen.flatMap((i) =>
        i.light < 0.04
          ? [`${i.url} all but disappears on a light tab at 16×16`]
          : i.dark < 0.04 && !i.svg
            ? [`${i.url} all but disappears on a dark tab at 16×16`]
            : [],
      );
      const concerns = [
        ...vanishing,
        !hasIco && "No /favicon.ico",
        !icons.some(
          (i) => /svg/.test(i.params.type ?? "") || /\.svg\b/.test(i.href),
        ) && "No SVG favicon",
        !touch.length && "No apple-touch-icon",
      ].filter(Boolean);
      return leaving(
        verdict({
          errors,
          concerns,
          unsure,
          ok: `SVG, ICO and touch icons all load${seen.length ? ", and stand out at 16×16" : ""}`,
        }),
        !ctx.browser?.images && NO_BROWSER,
      );
    },
  },
  "color-scheme": {
    auto: "full",
    run(ctx, t) {
      const meta = ctx.home.meta("color-scheme");
      const css = /(^|[;{\s])color-scheme\s*:/.test(ctx.css);
      const dark = (ctx.browser?.modes ?? []).filter((m) => m.dark?.differs);
      if (!meta && !css)
        return dark.length
          ? fail(
              "The site has a dark mode, but declares no color-scheme, so controls and scrollbars stay light",
            )
          : t.missing("No color-scheme declared in HTML or CSS");
      const claims = /dark/.test(meta ?? "");
      if (dark.length && !claims)
        return warn(
          meta
            ? `The site has a dark mode, but the meta tag says "${meta}"`
            : "color-scheme is set in CSS only, so the first paint can still flash white in dark mode",
        );
      if (claims && ctx.browser?.modes?.length && !dark.length)
        return warn(
          `The meta tag says "${meta}", but the page looks the same in dark mode`,
        );
      return meta
        ? pass(`<meta name="color-scheme" content="${meta}">`)
        : warn(
            "color-scheme is set in CSS only, so the first paint can still flash white",
          );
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
    auto: "full",
    run: (ctx, t) =>
      /text-wrap(-style)?\s*:\s*(balance|pretty)/.test(ctx.css)
        ? pass("text-wrap: balance or pretty is in use")
        : t.missing("No text-wrap: balance or pretty in the CSS"),
  },
  "feed-discovery": {
    auto: "full",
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
    auto: "full",
    run: feature("css", /@container\b/, "Container queries"),
  },
  "customizable-select": {
    auto: "full",
    run: feature(
      "css",
      /appearance\s*:\s*base-select/,
      "appearance: base-select",
    ),
  },
  "dialog-element": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const fake = perPage(ctx, (p) =>
        p
          .dom('[role="dialog"], [role="alertdialog"]')
          .toArray()
          .filter((el) => el.name !== "dialog")
          .map(
            (el) =>
              `<${el.name} role="${el.attribs.role}"> instead of <dialog>`,
          ),
      );
      const tried = triggersOf(ctx).filter((t) => t.dialog);
      const rest = unopened(ctx);
      if (!fake.length && !tried.length)
        return rest
          ? leaving(pass("<dialog> is in use"), rest)
          : na("No dialogs found");
      const errors = [];
      for (const t of tried.filter((x) => x.modal)) {
        const say = (m) => errors.push(`${t.url}: "${t.label}" ${m}`);
        if (!t.focusEntered) say("opens a dialog that focus does not enter");
        if (t.focusEscaped) say("opens a dialog that focus can leave");
        if (!t.escapeCloses) say("opens a dialog that Escape does not close");
        else if (!t.focusReturned)
          say("does not get focus back when its dialog closes");
      }
      return leaving(
        verdict({
          errors,
          concerns: fake,
          ok: `${count(tried.length, "dialog")} opened: focus enters, stays and returns, and Escape closes`,
        }),
        rest,
      );
    },
  },
  "popover-api": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      if (!ctx.pages.some((p) => p.dom("[popover]").length))
        return na("No popovers found");
      const tried = triggersOf(ctx).filter((t) => t.popover);
      const auto = (t) =>
        ctx.pages.some((p) =>
          p
            .dom("[popover]")
            .toArray()
            .some(
              (el) =>
                el.attribs.id === t.target && el.attribs.popover !== "manual",
            ),
        );
      const errors = tried.flatMap((t) => {
        const say = (m) => `${t.url}: "${t.label}" ${m}`;
        if (!t.byKeyboard) return [say("does not open its popover with Enter")];
        return auto(t) && !t.escapeCloses
          ? [say("opens a popover that Escape does not close")]
          : [];
      });
      return leaving(
        verdict({
          errors,
          ok: tried.length
            ? `${count(tried.length, "popover")} opened with Enter and closed with Escape`
            : "The popover attribute is in use",
        }),
        !tried.length &&
          "Open each popover by hand; no button with popovertarget was found",
      );
    },
  },
  "invoker-commands": {
    auto: "full",
    run(ctx) {
      const errors = perPage(ctx, (p) =>
        p
          .dom("button[commandfor]")
          .toArray()
          .filter(
            (el) =>
              !el.attribs.command ||
              !p
                .dom("[id]")
                .is((_, n) => n.attribs.id === el.attribs.commandfor),
          )
          .map(
            (el) =>
              `commandfor="${el.attribs.commandfor}" has no command or no target`,
          ),
      );
      const tried = triggersOf(ctx).filter((t) => t.invoker);
      for (const t of tried)
        if (!t.byKeyboard)
          errors.push(`${t.url}: "${t.label}" does nothing with Enter`);
      if (errors.length) return fail(errors[0], errors.slice(1));
      if (!ctx.pages.some((p) => p.dom("button[commandfor]").length))
        return na("Invoker commands are not used");
      return leaving(
        pass(
          tried.length
            ? `${count(tried.length, "command button")} work with Enter`
            : "Invoker commands point at real targets",
        ),
        !tried.length && "Activate each command button by keyboard.",
      );
    },
  },
  "built-in-ai": {
    auto: "full",
    note: "Check the fallback on a browser without the APIs.",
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
