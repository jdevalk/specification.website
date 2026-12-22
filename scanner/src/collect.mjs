// Gathers everything the checks need, once, so that checks stay pure functions
// over a context and a scan stays polite to the site being scanned.
import { randomBytes } from "node:crypto";
import * as cheerio from "cheerio";
import { createClient, isPrivateHost } from "./http.mjs";
import { createDns } from "./dns.mjs";
import { inspectTls } from "./tls.mjs";
import { isChallenge, trouble } from "./outcome.mjs";
import { crawl } from "./crawl.mjs";
import { fieldData, oldUrls } from "./outside.mjs";
import { parseLinkHeader, parseRobots, robotsAllows } from "./parse.mjs";

const ROBOTS_NAME = "specificationwebsitescanner";

export class ScanError extends Error {}

export function normaliseTarget(input) {
  const raw = input.trim();
  const local = /^(localhost|127\.|\[::1\])/.test(raw);
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(raw)
    ? raw
    : `${local ? "http" : "https"}://${raw}`;
  if (!URL.canParse(url)) throw new ScanError(`Not a valid URL: ${input}`);
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol))
    throw new ScanError(`Only http and https can be scanned: ${input}`);
  u.hash = "";
  u.username = "";
  u.password = "";
  return u.href;
}

export const isHtml = (res) =>
  /^(text\/html|application\/xhtml\+xml)/i.test(
    res.headers["content-type"] ?? "",
  );

function makePage(res) {
  const $ = cheerio.load(res.text);
  const base = $("base[href]").first().attr("href");
  const baseUrl =
    base && URL.canParse(base, res.url) ? new URL(base, res.url).href : res.url;
  const resolve = (href) =>
    href != null && URL.canParse(href, baseUrl)
      ? new URL(href, baseUrl).href
      : null;
  const linkHeader = parseLinkHeader(res.headers.link).map((l) => ({
    ...l,
    href: URL.canParse(l.href, res.url)
      ? new URL(l.href, res.url).href
      : l.href,
    from: "header",
  }));
  const linkTags = $("link[rel]")
    .toArray()
    .map((el) => ({
      href: resolve($(el).attr("href")) ?? "",
      rel: $(el).attr("rel").toLowerCase().split(/\s+/).filter(Boolean),
      params: { ...el.attribs },
      from: "head",
    }));
  return {
    url: res.url,
    status: res.status,
    headers: res.headers,
    setCookie: res.setCookie,
    informational: res.informational,
    html: res.text,
    body: res.body,
    wireBytes: res.wireBytes,
    hops: res.hops ?? [],
    $,
    // What visitors get. The browser replaces this with the rendered document,
    // so client-rendered sites are not judged on an empty shell.
    dom: $,
    resolve,
    linkHeader,
    links: [...linkHeader, ...linkTags],
    rel: (name) =>
      [...linkHeader, ...linkTags].filter((l) => l.rel.includes(name)),
    meta: (name) => {
      const el = $("meta")
        .toArray()
        .find(
          (m) =>
            (m.attribs.name ?? m.attribs.property ?? "").toLowerCase() ===
            name.toLowerCase(),
        );
      return el ? (el.attribs.content ?? "").trim() : null;
    },
  };
}

async function findSitemap(ctx) {
  const declared = ctx.robots.sitemaps.filter((s) =>
    URL.canParse(s, ctx.origin),
  );
  const guesses = ["/sitemap.xml", "/sitemap_index.xml", "/sitemap-index.xml"];
  for (const candidate of [...declared, ...guesses]) {
    const url = new URL(candidate, ctx.origin).href;
    const res = await ctx.http.follow(url);
    if (res.status !== 200 || !/<(urlset|sitemapindex)\b/.test(res.text))
      continue;
    const $ = cheerio.load(res.text, { xml: true });
    const locs = (selector) =>
      $(selector)
        .toArray()
        .map((el) => $(el).text().trim());
    const isIndex = $("sitemapindex").length > 0;
    const sitemap = {
      url,
      res,
      $,
      declared: declared.length > 0,
      isIndex,
      children: isIndex ? locs("sitemapindex > sitemap > loc") : [],
      urls: isIndex ? [] : locs("urlset > url > loc"),
      childResults: [],
    };
    for (const child of sitemap.children.slice(0, 10)) {
      const c = await ctx.http.follow(child);
      const c$ = cheerio.load(c.text, { xml: true });
      const urls = c$("urlset > url > loc")
        .toArray()
        .map((el) => c$(el).text().trim());
      sitemap.childResults.push({ url: child, res: c, $: c$, urls });
      sitemap.urls.push(...urls);
    }
    return sitemap;
  }
  return null;
}

/** Prefer variety: one URL per first path segment before a second from any. */
export function chooseSample(urls, limit) {
  const buckets = new Map();
  for (const url of urls) {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    const key = `${segments[0] ?? ""}|${Math.min(segments.length, 3)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(url);
  }
  const out = [];
  while (out.length < limit && buckets.size)
    for (const [key, list] of buckets) {
      if (out.length >= limit) break;
      out.push(list.shift());
      if (!list.length) buckets.delete(key);
    }
  return out;
}

async function samplePages(ctx, limit) {
  const seen = new Set([ctx.home.url]);
  const candidates = [];
  const add = (href) => {
    if (!href || !URL.canParse(href)) return;
    const u = new URL(href);
    u.hash = "";
    if (u.origin !== ctx.origin || u.search || seen.has(u.href)) return;
    if (/\.(?!html?$|php$|aspx?$)[a-z\d]{2,5}$/i.test(u.pathname)) return;
    seen.add(u.href);
    if (robotsAllows(ctx.robots, ROBOTS_NAME, u.pathname))
      candidates.push(u.href);
  };
  ctx.home
    .$("a[href]")
    .toArray()
    .forEach((el) => add(ctx.home.resolve(el.attribs.href)));
  ctx.rendered.forEach(add);
  (ctx.sitemap?.urls ?? []).slice(0, 2000).forEach(add);

  const chosen = chooseSample(candidates, limit);
  const results = await Promise.all(chosen.map((u) => ctx.http.follow(u)));
  const pages = [];
  for (const [i, res] of results.entries()) {
    const problem = trouble(res);
    if (!problem) {
      if (isHtml(res) && new URL(res.url).origin === ctx.origin)
        pages.push(makePage(res));
    } else
      ctx[problem].push({
        url: chosen[i],
        status: res.status,
        error: res.error,
        inSitemap: ctx.sitemap?.urls.includes(chosen[i]) ?? false,
      });
    if (res.hops.length) ctx.redirected.push({ from: chosen[i], res });
  }
  return pages;
}

async function loadAssets(ctx) {
  const css = new Set();
  const js = new Set();
  for (const page of ctx.pages) {
    page
      .$('link[rel~="stylesheet"][href]')
      .toArray()
      .forEach((el) => css.add(page.resolve(el.attribs.href)));
    page
      .$("script[src]")
      .toArray()
      .forEach((el) => js.add(page.resolve(el.attribs.src)));
  }
  const get = async (urls, max) =>
    (
      await Promise.all(
        [...urls]
          .filter(Boolean)
          .slice(0, max)
          .map((u) => ctx.http.follow(u)),
      )
    ).filter((r) => r.status === 200);
  [ctx.stylesheets, ctx.scripts] = await Promise.all([
    get(css, 15),
    get(
      [...js].filter((u) => u && ctx.isFirstParty(u)),
      15,
    ),
  ]);
  const inline = (selector) =>
    ctx.pages.flatMap((p) =>
      p
        .$(selector)
        .toArray()
        .map((el) => p.$(el).text()),
    );
  ctx.css = [
    ...ctx.stylesheets.map((s) => s.text),
    ...inline("style"),
    ...ctx.pages.flatMap((p) =>
      p
        .$("[style]")
        .toArray()
        .map((el) => el.attribs.style),
    ),
  ]
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  ctx.js = [
    ...ctx.scripts.map((s) => s.text),
    ...inline("script:not([src]):not([type*='json'])"),
  ].join("\n");
}

export async function collect(input, options = {}) {
  const target = normaliseTarget(input);
  const allowPrivate = isPrivateHost(new URL(target).hostname);
  const http = createClient({
    timeout: options.timeout,
    maxRequests: options.maxRequests ?? 400 + (options.crawl ?? 60),
    allowPrivate,
  });

  try {
    const first = await http.follow(target);
    if (!first.status)
      throw new ScanError(`Could not load ${target}: ${first.error}`);
    if (first.error) throw new ScanError(`${target}: ${first.error}`);
    // A challenge or error page would otherwise be graded as if it were the site.
    if (isChallenge(first))
      throw new ScanError(
        `${first.url} answers with a bot check, so there is nothing to grade`,
      );
    if (first.status >= 400)
      throw new ScanError(
        `${first.url} answered ${first.status}` +
          ([401, 403, 429, 503].includes(first.status)
            ? " — the site may be blocking automated requests"
            : ""),
      );
    if (!isHtml(first))
      throw new ScanError(
        `${first.url} is ${first.headers["content-type"] ?? "untyped"}, not HTML`,
      );

    const home = makePage(first);
    const { origin, hostname, protocol } = new URL(home.url);
    const bare = hostname.replace(/^www\./, "");
    const ctx = {
      target,
      http,
      home,
      origin,
      host: hostname,
      isHttps: protocol === "https:",
      isLocal: allowPrivate,
      broken: [],
      unsure: [],
      redirected: first.hops.length ? [{ from: target, res: first }] : [],
      isFirstParty: (url) => {
        if (!URL.canParse(url)) return false;
        const h = new URL(url).hostname;
        return h === bare || h.endsWith(`.${bare}`);
      },
      get: (path, opts) => http.get(new URL(path, origin).href, opts),
      follow: (path, opts) => http.follow(new URL(path, origin).href, opts),
    };
    ctx.dns =
      options.dnsClient ??
      (options.dns === false || allowPrivate ? null : createDns(http));

    const [robotsRes, missing, plain, tlsInfo] = await Promise.all([
      ctx.follow("/robots.txt"),
      ctx.follow(`/spec-scan-${randomBytes(8).toString("hex")}`),
      ctx.isHttps ? http.get(`http://${hostname}/`) : null,
      options.tlsInfo ?? inspectTls(home.url),
    ]);
    ctx.robotsRes = robotsRes;
    ctx.robots = parseRobots(
      robotsRes.status === 200 && !isHtml(robotsRes) ? robotsRes.text : "",
    );
    ctx.missing = missing;
    ctx.missingPage = isHtml(missing) ? makePage(missing) : null;
    ctx.plain = plain;
    ctx.tls = tlsInfo;
    ctx.sitemap = await findSitemap(ctx);
    // Some sites only have links once their scripts have run.
    ctx.rendered = [];
    const inHtml = home
      .$("a[href]")
      .toArray()
      .map((el) => home.resolve(el.attribs.href))
      .filter((u) => u && new URL(u).origin === origin);
    if (inHtml.length < 2 && options.browser !== false) {
      const { renderedLinks } = await import("./browser.mjs");
      ctx.rendered = await renderedLinks(ctx, options);
    }
    ctx.pages = [home, ...(await samplePages(ctx, (options.pages ?? 5) - 1))];
    [ctx.crawl, ctx.history, ctx.field] = await Promise.all([
      crawl(ctx, {
        limit: options.crawl ?? 60,
        agent: ROBOTS_NAME,
        toPage: makePage,
        isHtml,
      }),
      options.history ??
        (options.outside === false || allowPrivate
          ? null
          : oldUrls(ctx, ROBOTS_NAME)),
      options.cruxKey && !allowPrivate ? fieldData(ctx, options.cruxKey) : null,
      loadAssets(ctx),
    ]);

    ctx.browser = null;
    if (options.browser !== false) {
      const { inspectInBrowser } = await import("./browser.mjs");
      ctx.browser = await inspectInBrowser(ctx, options);
    }
    return ctx;
  } catch (e) {
    await http.close();
    throw e;
  }
}
