import { domainToUnicode } from "node:url";
import {
  guessLanguage,
  isWrittenIn,
  languageName,
  matchesGuess,
} from "../language.mjs";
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
      ...ctx.crawl.pages.map((p) => p.lang),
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

/** A confident guess that rules the declared language out. */
export const isGuessWrong = (guess, tag) => matchesGuess(guess, tag) === false;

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
    auto: "full",
    async run(ctx, t) {
      const crawled = ctx.crawl.pages;
      const withAlternates = crawled.filter((p) => p.alternates.length);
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
      const known = new Map(crawled.map((p) => [strip(p.url), p]));
      const elsewhere = new Map();
      for (const p of withAlternates) {
        const list = p.alternates.filter((a) => URL.canParse(a.href));
        for (const a of p.alternates) {
          const problem = hreflangProblem(a.lang);
          if (problem) errors.push(`${p.url}: hreflang ${problem}`);
        }
        if (!list.some((a) => strip(a.href) === strip(p.url)))
          errors.push(`${p.url}: does not list itself`);
        if (!list.some((a) => a.lang.toLowerCase() === "x-default"))
          concerns.push(`${p.url}: no x-default`);
        for (const a of list) {
          if (strip(a.href) === strip(p.url)) continue;
          const other = known.get(strip(a.href));
          if (!other) elsewhere.set(a.href, p);
          else {
            if (
              !other.alternates.some(
                (b) => URL.canParse(b.href) && strip(b.href) === strip(p.url),
              )
            )
              errors.push(`${other.url} does not link back to ${p.url}`);
            if (
              a.lang.toLowerCase() !== "x-default" &&
              other.guess &&
              isGuessWrong(other.guess, a.lang)
            )
              errors.push(
                `${other.url} is offered as ${a.lang}, but reads like ${languageName(other.guess.langs)}`,
              );
          }
        }
      }
      // Alternates the crawl did not reach, on other domains for instance.
      const { load } = await import("cheerio");
      const { parseLinkHeader } = await import("../parse.mjs");
      for (const [href, p] of [...elsewhere].slice(0, 6)) {
        const res = await ctx.http.follow(href);
        const problem = trouble(res);
        if (problem) {
          (problem === "broken" ? errors : unsure).push(
            `${p.url}: alternate ${answers(href, res)}`,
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
            strip(new URL(h, res.url).href) === strip(p.url),
        );
        if (!back) errors.push(`${href} does not link back to ${p.url}`);
      }
      return verdict({
        errors: [...new Set(errors)],
        concerns,
        unsure,
        ok: `Valid and reciprocal on ${count(withAlternates.length, "page")}`,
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
    auto: "full",
    run(ctx) {
      const list = ctx.crawl.pages
        .flatMap((p) => p.alternates)
        .filter(
          (a) => URL.canParse(a.href) && a.lang.toLowerCase() !== "x-default",
        );
      if (!list.length)
        return multilingual(ctx)
          ? manual(
              "Several languages without hreflang; check the URL pattern by hand",
            )
          : na("Only one language found");
      const query = list.filter((a) =>
        /[?&](lang|locale|hl|language)=/i.test(a.href),
      );
      if (query.length)
        return fail(
          "Languages are told apart by a query parameter",
          query.map((a) => a.href),
        );
      // The default language may live at the root; the others should agree.
      const kinds = new Map();
      for (const a of list) {
        const u = new URL(a.href);
        const code = primary(a.lang);
        const kind = new RegExp(`^/(${code})([-_]\\w+)?(/|$)`, "i").test(
          u.pathname,
        )
          ? "a path prefix"
          : u.hostname.toLowerCase().startsWith(`${code}.`)
            ? "a subdomain"
            : u.hostname !== ctx.host
              ? "a separate domain"
              : null;
        if (kind && !kinds.has(kind)) kinds.set(kind, a.href);
      }
      return kinds.size > 1
        ? warn(
            `Languages use different URL patterns: ${[...kinds.keys()].join(", ")}`,
            [...kinds].map(([k, u]) => `${k}: ${u}`),
          )
        : pass(
            `Languages have their own URLs${kinds.size ? `, by ${[...kinds.keys()][0]}` : ""}, e.g. ${list[0].href}`,
          );
    },
  },
  "lang-attribute": {
    auto: "full",
    note: "Only passages of about 20 words or more can be recognised.",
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
      const foreign = perPage(ctx, (p) =>
        p
          .dom("p,blockquote,li,dd,figcaption")
          .toArray()
          .filter((el) => !p.dom(el).find("p,li").length)
          .flatMap((el) => {
            const text = p.dom(el).text().replace(/\s+/g, " ").trim();
            const lang = p.dom(el).closest("[lang]").attr("lang");
            if (!lang || p.dom(el).find("[lang]").length) return [];
            if (isWrittenIn(text, lang, 18) !== false) return [];
            return `reads like ${languageName(guessLanguage(text, 18).langs)}, but is marked ${lang}: "${text.slice(0, 80)}"`;
          }),
      );
      const n = ctx.pages.reduce((s, p) => s + p.$("body [lang]").length, 0);
      return verdict({
        errors,
        concerns: foreign,
        ok: n
          ? `${count(n, "inline lang attribute")}, all valid; no unmarked passage found`
          : "No passage in another language found",
      });
    },
  },
  "language-switcher": {
    auto: "full",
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
      const errors = links
        .filter((el) => /^\p{RI}{2}$/u.test(p.dom(el).text().trim()))
        .map((el) => `Only a flag for ${el.attribs.hreflang}`);
      // Two pages that send a visitor to the same place lose where they were.
      const seen = new Map();
      for (const c of ctx.crawl.pages)
        for (const s of c.switcher) {
          if (!s.href || primary(s.lang) === primary(c.lang || "")) continue;
          const match = c.alternates.find(
            (a) => a.lang.toLowerCase() === s.lang.toLowerCase(),
          );
          if (match && strip(match.href) === strip(s.href)) continue;
          const key = `${s.lang} ${strip(s.href)}`;
          seen.set(key, [...(seen.get(key) ?? []), c.url]);
        }
      for (const [key, urls] of seen)
        if (urls.length > 2)
          errors.push(
            `Switching to ${key.replace(" ", " always lands on ")}, from ${count(urls.length, "different page")}`,
          );
      return verdict({
        errors,
        concerns: links
          .filter((el) => !el.attribs.lang && !p.dom(el).find("[lang]").length)
          .map((el) => `"${p.dom(el).text().trim()}" has no lang attribute`),
        ok: `${count(links.length, "language link")}, marked with their language, that keep visitors on the same page`,
      });
    },
  },
  "locale-content": forMultilingual(
    "Compare dates, numbers and prices between languages.",
  ),
  "localised-metadata": {
    auto: "full",
    note: "Short titles and alt texts hold too few words to recognise a language by.",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const og = p.meta("og:locale");
        const lang = langOf(p);
        return og && lang && primary(og.replace("_", "-")) !== primary(lang)
          ? `og:locale is ${og}, but the page is ${lang}`
          : null;
      });
      for (const p of ctx.crawl.pages) {
        const words = [p.title, p.description].filter(Boolean).join(". ");
        if (p.lang && isWrittenIn(words, p.lang, 14) === false)
          errors.push(
            `${p.url}: the title and description read like ${languageName(guessLanguage(words, 14).langs)}, but the page is ${p.lang}`,
          );
      }
      for (const p of ctx.pages) {
        const alts = p
          .dom("img[alt]")
          .toArray()
          .map((el) => el.attribs.alt)
          .join(". ");
        if (langOf(p) && isWrittenIn(alts, langOf(p), 25) === false)
          errors.push(
            `${p.url}: the alt texts read like ${languageName(guessLanguage(alts, 25).langs)}, but the page is ${langOf(p)}`,
          );
      }
      if (errors.length) return fail(errors[0], errors.slice(1));
      return multilingual(ctx)
        ? pass(
            `Titles and descriptions match the language of ${count(ctx.crawl.pages.length, "page")}`,
          )
        : na("Only one language found");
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
