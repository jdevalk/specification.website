// Follows links beyond the sample, without a browser, and keeps only a summary
// of each page. This is what shows orphans, dead links and one-way hreflang.
import { answers, isChallenge, trouble } from "./outcome.mjs";
import { robotsAllows } from "./parse.mjs";
import { proseOf, guessLanguage } from "./language.mjs";

const HELP = /^(contact( us)?|help|support|faq|get help)$/i;
const SIGN_IN =
  /^(log ?in|sign ?in|sign ?up|register|my account|account|inloggen|aanmelden|mijn account|anmelden|einloggen|mein konto|se connecter|connexion|mon compte|iniciar sesión|mi cuenta|accedi|entrar|logga in|log ind|logg inn)\b.{0,25}$/i;
const text = ($, el) => $(el).text().replace(/\s+/g, " ").trim();

function helpPlace($) {
  const a = $("a[href]")
    .toArray()
    .find((el) => HELP.test(text($, el)));
  if (!a) return null;
  return $(a).closest("header").length
    ? "the header"
    : $(a).closest("footer").length
      ? "the footer"
      : "the page body";
}

const directives = (p) =>
  [p.meta("robots"), p.headers["x-robots-tag"]].filter(Boolean).join(",");

export function summarisePage(p) {
  const { $ } = p;
  const resolved = (selector, attribute) =>
    $(selector)
      .toArray()
      .map((el) => p.resolve(el.attribs[attribute]))
      .filter((u) => u && /^https?:/.test(u));
  const lang = ($("html").attr("lang") ?? "").trim();
  return {
    url: p.url,
    title: text($, $("head > title").first()),
    description: p.meta("description"),
    canonical: p.rel("canonical")[0]?.href ?? null,
    noindex: /\b(noindex|none)\b/i.test(directives(p)),
    lang,
    guess: guessLanguage(proseOf($), 60),
    alternates: p
      .rel("alternate")
      .filter((l) => l.params.hreflang)
      .map((l) => ({ lang: l.params.hreflang, href: l.href })),
    switcher: $("a[hreflang]")
      .toArray()
      .map((el) => ({
        lang: el.attribs.hreflang,
        href: p.resolve(el.attribs.href),
      })),
    help: helpPlace($),
    // Search boxes and newsletter fields are not what the form topics are about.
    form: $("form")
      .toArray()
      .some(
        (f) =>
          $(f).find(
            "textarea,select,input:not([type=hidden],[type=search],[type=submit],[type=button],[type=image],[type=reset])",
          ).length > 1,
      ),
    signIn:
      $("input[type=password]").length > 0 ||
      $("a[href],button")
        .toArray()
        .some((el) => SIGN_IN.test(text($, el))),
    links: [...new Set(resolved("a[href]", "href").map(bare))],
    insecure: $(
      "img[src],script[src],iframe[src],video[src],audio[src],source[src],link[rel~=stylesheet][href],form[action]",
    )
      .toArray()
      .map((el) => el.attribs.src ?? el.attribs.href ?? el.attribs.action)
      .filter((u) => /^http:\/\//i.test(u)),
  };
}

const bare = (href) => {
  const u = new URL(href);
  u.hash = "";
  return u.href;
};

/** Links that change something when followed; never requested. */
export const RISKY =
  /(log|sign)[-_]?(out|off)|uitloggen|afmelden|abmelden|deconnexion|cerrar-sesion|unsubscribe|add[-_]?to[-_]?(cart|basket|bag)|\/(cart|basket)\/add|[/_-](delete|remove|destroy)([/_-]|$)|(^|[/?&])add-to-cart=/i;

export const riskyLink = (href) => {
  if (!URL.canParse(href)) return false;
  const u = new URL(href);
  return RISKY.test(u.pathname + u.search);
};

export async function crawl(ctx, { limit, agent, toPage, isHtml }) {
  const pages = new Map();
  const broken = [];
  const inlinks = new Map();
  const queued = new Set();
  const queue = [];
  let skipped = 0;
  let refused = 0;

  const add = (href, from) => {
    if (!href || !URL.canParse(href)) return;
    const url = bare(href);
    const u = new URL(url);
    if (u.origin !== ctx.origin) return;
    if (from && from !== url) {
      if (!inlinks.has(url)) inlinks.set(url, new Set());
      inlinks.get(url).add(from);
    }
    if (queued.has(url) || u.search || riskyLink(url)) return;
    if (/\.(?!html?$|php$|aspx?$)[a-z\d]{2,5}$/i.test(u.pathname)) return;
    if (!robotsAllows(ctx.robots, agent, u.pathname)) return;
    queued.add(url);
    queue.push(url);
  };
  const record = (page, asked) => {
    const summary = summarisePage(page);
    summary.asked = asked;
    pages.set(page.url, summary);
    summary.links.forEach((l) => add(l, page.url));
    summary.alternates.forEach((a) => add(a.href));
  };

  const sampled = new Map(ctx.pages.map((p) => [p.url, p]));
  for (const p of ctx.pages) queued.add(bare(p.url));
  for (const p of ctx.pages) record(p, p.url);
  ctx.rendered.forEach((u) => add(u, ctx.home.url));
  (ctx.sitemap?.urls ?? []).slice(0, 5000).forEach((u) => add(u));

  let visited = pages.size;
  const worker = async () => {
    while (queue.length) {
      if (visited >= limit) {
        skipped = queue.length;
        return;
      }
      const url = queue.shift();
      visited++;
      const res = await ctx.http.follow(url, { fresh: true });
      const problem = trouble(res);
      if (isChallenge(res) || res.status === 429) {
        // The site has asked us to stop, so do.
        if (++refused >= 3) queue.length = 0;
        continue;
      }
      if (problem === "broken") broken.push({ url, status: res.status });
      else if (!problem && res.hops.length)
        ctx.redirected.push({ from: url, res: { ...res, body: null } });
      if (
        !problem &&
        isHtml(res) &&
        new URL(res.url).origin === ctx.origin &&
        !pages.has(res.url) &&
        !sampled.has(res.url)
      )
        record(toPage(res), url);
    }
  };
  // Workers can run dry while others still find links, hence the outer loop.
  while (queue.length && visited < limit)
    await Promise.all(Array.from({ length: 4 }, worker));

  for (const b of broken) {
    b.inSitemap = ctx.sitemap?.urls.includes(b.url) ?? false;
    b.from = [...(inlinks.get(b.url) ?? [])];
  }
  return {
    pages: [...pages.values()],
    byUrl: pages,
    broken,
    inlinks,
    // Only a finished crawl can prove that something is linked from nowhere.
    // Links that need scripts were only read on the home page.
    complete:
      skipped === 0 && queue.length === 0 && !refused && !ctx.rendered.length,
    stopped: refused
      ? `The site's bot protection stopped the crawl after ${pages.size} pages.`
      : ctx.rendered.length
        ? "Links that only appear after JavaScript runs were followed from the home page alone."
        : `The crawl stopped at ${pages.size} pages; a higher --crawl covers more.`,
  };
}

/** A dead link, with a page it can be found on. */
export const describeBroken = (b) =>
  `${answers(b.url, b)}${b.from?.length ? `, linked from ${b.from[0]}` : ""}${b.inSitemap ? ", listed in the sitemap" : ""}`;
