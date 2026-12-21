import { domainToUnicode } from "node:url";
import { languageTagProblem } from "../parse.mjs";
import {
  answers,
  count,
  fail,
  feature,
  manual,
  na,
  pass,
  perPage,
  trouble,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const RTL = /^(ar|he|fa|ur|ps|sd|ug|yi|dv|ckb)\b/i;
const CJK = /^(ja|zh|ko|th)\b/i;
const langOf = (p) => (p.$("html").attr("lang") ?? "").trim();
const primary = (tag) => tag.toLowerCase().split("-")[0];

const alternates = (p) =>
  p
    .rel("alternate")
    .filter((l) => l.params.hreflang)
    .map((l) => ({ lang: l.params.hreflang, href: l.href }));

const hreflangProblem = (tag) => {
  if (tag.toLowerCase() === "x-default") return null;
  if (/-uk$/i.test(tag)) return `"${tag}" uses UK; the region code is GB`;
  return languageTagProblem(tag);
};

/** Signs that the site exists in more than one language. */
const languages = (ctx) =>
  new Set(
    [
      ...ctx.pages.map(langOf),
      ...ctx.pages.flatMap((p) => alternates(p).map((a) => a.lang)),
      ...ctx.pages.flatMap((p) =>
        p
          .$("a[hreflang]")
          .toArray()
          .map((el) => el.attribs.hreflang),
      ),
    ]
      .filter((l) => l && l.toLowerCase() !== "x-default")
      .map(primary),
  );

const multilingual = (ctx) => languages(ctx).size > 1;

const strip = (url) => {
  const u = new URL(url);
  return u.origin + u.pathname.replace(/\/$/, "") + u.search;
};

const switcherLinks = (p) =>
  p
    .$("a[hreflang]")
    .toArray()
    .filter((el) => primary(el.attribs.hreflang) !== primary(langOf(p)));

const forMultilingual = (left) => ({
  auto: "partial",
  left,
  run: (ctx) =>
    multilingual(ctx)
      ? manual(
          `The site is in ${count(languages(ctx).size, "language")}; ${left[0].toLowerCase()}${left.slice(1)}`,
        )
      : na("Only one language found"),
});

export default {
  "avoid-auto-geo-redirects": {
    auto: "partial",
    left: "Open the site through a VPN in another country; this only tests Accept-Language.",
    async run(ctx) {
      const seen = [];
      for (const lang of ["de", "ja", "en"]) {
        const res = await ctx.http.follow(ctx.home.url, {
          fresh: true,
          headers: { "accept-language": lang },
        });
        if (res.status !== 200)
          return unknown(
            `${ctx.home.url} answers ${res.status || res.error} for Accept-Language: ${lang}`,
          );
        seen.push([lang, res.url]);
      }
      const urls = new Set(seen.map(([, u]) => u));
      return urls.size > 1
        ? fail(
            "Accept-Language decides where visitors are sent",
            seen.map(([l, u]) => `${l} → ${u}`),
          )
        : pass("The same URL is served whatever Accept-Language says");
    },
  },
  hreflang: {
    auto: "partial",
    left: "Check that alternates are real translations of each other.",
    async run(ctx, t) {
      const withAlternates = ctx.pages.filter((p) => alternates(p).length);
      if (!withAlternates.length) {
        if (
          ctx.sitemap &&
          /hreflang=/.test(
            [ctx.sitemap, ...ctx.sitemap.childResults]
              .map((s) => s.res.text)
              .join(""),
          )
        )
          return pass("Declared in the sitemap; see that topic");
        return multilingual(ctx)
          ? t.missing("The site has several languages, but no hreflang")
          : na("Only one language found");
      }
      const errors = [];
      const concerns = [];
      const unsure = [];
      for (const p of withAlternates) {
        const list = alternates(p);
        for (const a of list) {
          const problem = hreflangProblem(a.lang);
          if (problem) errors.push(`${p.url}: hreflang ${problem}`);
        }
        if (
          !list.some(
            (a) => URL.canParse(a.href) && strip(a.href) === strip(p.url),
          )
        )
          errors.push(`${p.url}: does not list itself`);
        if (!list.some((a) => a.lang.toLowerCase() === "x-default"))
          concerns.push(`${p.url}: no x-default`);
      }
      const [first] = withAlternates;
      const { load } = await import("cheerio");
      const { parseLinkHeader } = await import("../parse.mjs");
      for (const a of alternates(first)
        .filter(
          (x) => URL.canParse(x.href) && strip(x.href) !== strip(first.url),
        )
        .slice(0, 4)) {
        const res = await ctx.http.get(a.href);
        const problem = trouble(res);
        if (problem) {
          (problem === "broken" ? errors : unsure).push(
            `${first.url}: alternate ${answers(a.href, res)}`,
          );
          continue;
        }
        const back = [
          ...load(res.text)("link[hreflang][href]")
            .toArray()
            .map((el) => el.attribs.href),
          ...parseLinkHeader(res.headers.link)
            .filter((l) => l.params.hreflang)
            .map((l) => l.href),
        ].some(
          (h) =>
            URL.canParse(h, res.url) &&
            strip(new URL(h, res.url).href) === strip(first.url),
        );
        if (!back) errors.push(`${a.href} does not link back to ${first.url}`);
      }
      return verdict({
        errors,
        concerns,
        unsure,
        ok: "Valid, self-referencing and reciprocal",
      });
    },
  },
  "idn-support": {
    auto: "partial",
    left: "Check that sign-up forms accept addresses at internationalised domains.",
    run(ctx) {
      if (!ctx.host.split(".").some((l) => l.startsWith("xn--")))
        return na("The domain is plain ASCII");
      const name = domainToUnicode(ctx.host);
      if (!name) return fail(`${ctx.host} is not valid Punycode`);
      return /\p{Script=Latin}/u.test(name.split(".")[0]) &&
        /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(name.split(".")[0])
        ? warn(`${name} mixes scripts, so browsers show the Punycode form`)
        : pass(`${ctx.host} is ${name}`);
    },
  },
  "international-url-structure": {
    auto: "partial",
    left: "Check that every section follows the same pattern.",
    run(ctx) {
      const list = ctx.pages
        .flatMap(alternates)
        .filter((a) => URL.canParse(a.href));
      if (!list.length)
        return multilingual(ctx)
          ? manual(
              "Several languages without hreflang; check the URL pattern by hand",
            )
          : na("Only one language found");
      const query = list.filter((a) =>
        /[?&](lang|locale|hl|language)=/i.test(a.href),
      );
      return query.length
        ? fail(
            "Languages are told apart by a query parameter",
            query.map((a) => a.href),
          )
        : pass(`Languages have their own URLs, e.g. ${list[0].href}`);
    },
  },
  "lang-attribute": {
    auto: "partial",
    left: "Look for passages in another language that carry no lang.",
    run(ctx) {
      const errors = perPage(ctx, (p) =>
        p
          .$("body [lang]")
          .toArray()
          .map(
            (el) =>
              languageTagProblem(el.attribs.lang) &&
              `<${el.name}> lang ${languageTagProblem(el.attribs.lang)}`,
          )
          .filter(Boolean),
      );
      if (errors.length) return fail(errors[0], errors.slice(1));
      const n = ctx.pages.reduce((s, p) => s + p.$("body [lang]").length, 0);
      return n
        ? pass(`${count(n, "inline lang attribute")}, all valid`)
        : manual(
            "No inline lang attributes, which is right only if no passage is in another language",
          );
    },
  },
  "language-switcher": {
    auto: "partial",
    left: "Check that switching keeps the visitor on the same page.",
    run(ctx) {
      const pages = ctx.pages.filter((p) => switcherLinks(p).length);
      if (!pages.length)
        return multilingual(ctx)
          ? manual(
              "Several languages, but no links with hreflang to recognise a switcher by",
            )
          : na("Only one language found");
      const p = pages[0];
      const links = switcherLinks(p);
      return verdict({
        errors: links
          .filter((el) => /^\p{RI}{2}$/u.test(p.dom(el).text().trim()))
          .map((el) => `Only a flag for ${el.attribs.hreflang}`),
        concerns: links
          .filter((el) => !el.attribs.lang && !p.dom(el).find("[lang]").length)
          .map((el) => `"${p.dom(el).text().trim()}" has no lang attribute`),
        ok: `${count(links.length, "language link")}, each marked with its language`,
      });
    },
  },
  "locale-content": forMultilingual(
    "Compare dates, numbers and prices between languages.",
  ),
  "localised-metadata": {
    auto: "partial",
    left: "Read titles, descriptions and alt text in each language.",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const og = p.meta("og:locale");
        const lang = langOf(p);
        return og && lang && primary(og.replace("_", "-")) !== primary(lang)
          ? `og:locale is ${og}, but the page is ${lang}`
          : null;
      });
      if (errors.length) return fail(errors[0], errors.slice(1));
      if (!multilingual(ctx)) return na("Only one language found");
      return manual("Several languages found; compare the metadata by hand");
    },
  },
  "plural-rules": forMultilingual(
    "Check counters with 0, 1, 2, 5 and 21 items.",
  ),
  "rtl-support": {
    auto: "partial",
    left: "Look at a mirrored page for icons and layouts that did not flip.",
    run(ctx) {
      const rtl = ctx.pages.filter((p) => RTL.test(langOf(p)));
      if (!rtl.length) return na("No right-to-left page among those scanned");
      const errors = rtl
        .filter(
          (p) =>
            (
              p.$("html").attr("dir") ?? p.$("body").attr("dir")
            )?.toLowerCase() !== "rtl",
        )
        .map((p) => `${p.url}: ${langOf(p)} without dir="rtl"`);
      return verdict({
        errors,
        concerns: /(margin|padding|inset)-inline/.test(ctx.css)
          ? []
          : ["No CSS logical properties found"],
        ok: 'dir="rtl" and logical properties are in use',
      });
    },
  },
  "sitemap-hreflang": {
    auto: "full",
    run(ctx) {
      const units = ctx.sitemap
        ? [ctx.sitemap, ...ctx.sitemap.childResults]
        : [];
      const map = new Map();
      const errors = [];
      for (const u of units)
        u.$("urlset > url")
          .toArray()
          .slice(0, 2000)
          .forEach((el) => {
            const links = u.$(el).children("xhtml\\:link[hreflang]").toArray();
            if (!links.length) return;
            const loc = u.$(el).children("loc").text().trim();
            map.set(
              loc,
              links.map((l) => l.attribs.href),
            );
            for (const l of links) {
              const problem = hreflangProblem(l.attribs.hreflang);
              if (problem) errors.push(`${loc}: hreflang ${problem}`);
            }
            if (!links.some((l) => l.attribs.href === loc))
              errors.push(`${loc} does not list itself`);
          });
      if (!map.size) return na("No hreflang in the sitemap");
      for (const [loc, hrefs] of map)
        for (const h of hrefs)
          if (h !== loc && map.has(h) && !map.get(h).includes(loc))
            errors.push(`${h} does not list ${loc} back`);
      return verdict({
        errors,
        ok: `${count(map.size, "URL")} with valid, reciprocal alternates`,
      });
    },
  },
  "translate-attribute": {
    auto: "partial",
    left: "Machine-translate a page and look for mangled brand names or code.",
    run: (ctx) =>
      ctx.pages.some((p) => p.$('[translate="no"],.notranslate').length)
        ? pass('translate="no" is in use')
        : na(
            "Not used; only needed for names and code that must survive translation",
          ),
  },
  "writing-modes": {
    auto: "partial",
    left: "Have a reader of the language check line breaks.",
    run: (ctx) =>
      /writing-mode\s*:/.test(ctx.css)
        ? feature("css", /writing-mode\s*:/, "writing-mode")(ctx)
        : ctx.pages.some((p) => CJK.test(langOf(p)))
          ? /(line-break|word-break|text-autospace)\s*:/.test(ctx.css)
            ? pass("Explicit line-breaking rules for East Asian text")
            : manual("East Asian text without line-break or word-break rules")
          : na("No vertical or East Asian text found"),
  },
};
