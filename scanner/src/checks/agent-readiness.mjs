import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { parse as parseYaml } from "yaml";
import { chooseSample } from "../collect.mjs";
import { a2aAnswers, mcpTools } from "../rpc.mjs";
import { parseCacheControl } from "../parse.mjs";
import {
  answers,
  count,
  fail,
  isObject,
  json,
  jsonDocument,
  leaving,
  na,
  pass,
  probe,
  requireKeys,
  trouble,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";
import { feedsOf } from "./foundations.mjs";
import { jsonLd, structuredData } from "./seo.mjs";

const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "PerplexityBot",
  "Perplexity-User",
  "Meta-ExternalAgent",
  "Amazonbot",
  "Bytespider",
];

// Registered at IANA, limited to those a site could plausibly send, plus the
// unregistered ones this specification itself documents.
const RELS = new Set(
  `about acl alternate amphtml api-catalog appendix archives author bookmark canonical cite-as
  collection compression-dictionary contents convertedfrom copyright create-form current describedby
  describes disclosure dns-prefetch duplicate edit edit-form edit-media enclosure external first
  glossary help hosts hub icon index intervalafter item last latest-version license linkset lrdd
  manifest mask-icon me media-feed memento micropub modulepreload monitor next next-archive nofollow
  noopener noreferrer opener openid2.local_id original payment pingback preconnect predecessor-version
  prefetch preload prerender prev prev-archive preview previous privacy-policy profile publication
  related replies restconf ruleinput search section self service service-desc service-doc service-meta
  sitemap sponsored start status stylesheet subsection successor-version sunset tag
  terms-of-service timegate timemap type ugc up version-history via webmention working-copy
  working-copy-of deprecation security expect mcp nlweb agent-skills ai-catalog schemamap`.split(
    /\s+/,
  ),
);

const isMarkdown = (res) =>
  res.status === 200 &&
  /^text\/(markdown|x-markdown)/i.test(res.headers["content-type"] ?? "");

/** A text file at a path; null when absent, including HTML fallbacks. */
async function text(ctx, path) {
  const res = await ctx.follow(path);
  if (trouble(res) === "unsure") return { blocked: true, res };
  return res.status === 200 &&
    !/text\/html/i.test(res.headers["content-type"] ?? "")
    ? { res }
    : null;
}

const blocked = (path, { res }) => unknown(answers(path, res));

// Endpoints that only take POST answer a GET with 400 or 405, so only a plain
// "not here" counts.
const reachable = async (ctx, urls) =>
  (await probe(ctx, urls, { limit: 6 })).errors.filter((e) =>
    /answers 4(04|10)$/.test(e),
  );

const list = (v) => (Array.isArray(v) ? v.filter(isObject) : []);
const absolute = (v) => (typeof v === "string" && URL.canParse(v) ? v : null);

/** Markdown and HTML versions of a sentence only agree on the letters. */
const words = (s) =>
  s
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

/** The longer paragraphs of a page's main content. */
function prose(page) {
  const root = page.$("main, article, [role=main]").first();
  return (
    (root.length ? root : page.$("body"))
      .find("p")
      .toArray()
      // Code and symbols are written differently in the two formats.
      .filter((el) => !page.$(el).find("code,abbr,time,sup,kbd").length)
      .map((el) => page.$(el).text().trim())
      .filter((s) => s.length > 60)
      .slice(0, 12)
  );
}

function frontMatter(source) {
  const block = source.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  if (!block) return null;
  try {
    const data = parseYaml(block);
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

/** Server cards name their endpoint in different places; the drafts moved it. */
function endpointIn(card, from) {
  const spots = [
    ...list(card?.remotes).map((r) => r.url),
    ...list(card?.transports).map((r) => r.url ?? r.endpoint),
    card?.transport?.url ?? card?.transport?.endpoint,
    card?.endpoint,
    card?.url,
  ];
  const found = spots.find((s) => typeof s === "string" && !s.includes("{"));
  if (!found || !URL.canParse(found, from)) return null;
  const url = new URL(found, from);
  return /^https?:$/.test(url.protocol) ? url.href : null;
}

/** What an agent needs from each type to answer a question; "a|b" is either. */
const FACTS = {
  Article: ["headline", "datePublished", "author"],
  NewsArticle: ["headline", "datePublished", "author"],
  BlogPosting: ["headline", "datePublished", "author"],
  TechArticle: ["headline", "dateModified|datePublished", "author"],
  Product: ["name", "offers|hasVariant|aggregateRating|review"],
  Offer: ["price|priceSpecification", "priceCurrency|priceSpecification"],
  Event: ["name", "startDate", "location"],
  Recipe: ["name", "recipeIngredient", "recipeInstructions"],
  LocalBusiness: ["name", "address", "openingHoursSpecification|openingHours"],
  Restaurant: ["name", "address", "openingHoursSpecification|openingHours"],
  Store: ["name", "address", "openingHoursSpecification|openingHours"],
  JobPosting: ["title", "datePosted", "hiringOrganization", "description"],
  Organization: ["name", "url"],
  VideoObject: ["name", "uploadDate", "thumbnailUrl"],
};

async function markdownOf(page, ctx) {
  const out = [];
  let body = null;
  const link = page
    .rel("alternate")
    .find(
      (l) =>
        /^text\/markdown/i.test(l.params.type ?? "") &&
        strip(l.href) !== "/llms-full.txt" &&
        strip(l.href) !== "/llms.txt",
    );
  if (link) {
    const res = await ctx.http.follow(link.href);
    if (isMarkdown(res)) {
      out.push("linked with rel=alternate");
      body = res.text;
    } else if (trouble(res) !== "unsure")
      return {
        error: `${page.url}: the Markdown alternate ${link.href} answers ${res.status || res.error} as "${res.headers["content-type"]}"`,
      };
  }
  if (new URL(page.url).pathname !== "/") {
    const res = await ctx.http.get(page.url.replace(/(\/|\.html?)?$/, ".md"));
    if (isMarkdown(res)) {
      out.push("at .md");
      body ??= res.text;
    }
  }
  const res = await ctx.http.get(page.url, {
    fresh: true,
    headers: { accept: "text/markdown" },
  });
  const vary = /\baccept\b(?!-)/i.test(res.headers.vary ?? "");
  if (isMarkdown(res)) {
    out.push("through content negotiation");
    body ??= res.text;
    if (!vary)
      return {
        found: out,
        body,
        error: `${page.url}: Accept is negotiated, but Vary does not say so`,
      };
  }
  return { found: out, body };
}
const strip = (href) => (URL.canParse(href) ? new URL(href).pathname : href);

export default {
  "a2a-agent-cards": {
    auto: "full",
    note: "The scanner asks the endpoint for a task that cannot exist; it never sends the agent work.",
    run: jsonDocument({
      path: "/.well-known/agent-card.json",
      absent: "No agent card",
      validate: async (d, ctx) => {
        const errors = requireKeys(d, [
          "name",
          "description",
          "version",
          "supportedInterfaces",
          "capabilities",
          "defaultInputModes",
          "defaultOutputModes",
          "skills",
        ]);
        for (const i of list(d?.supportedInterfaces)) {
          const gone = requireKeys(i, [
            "url",
            "protocolBinding",
            "protocolVersion",
          ]);
          errors.push(...gone.map((g) => `supportedInterfaces: ${g}`));
        }
        for (const s of list(d?.skills))
          errors.push(
            ...requireKeys(s, ["id", "name", "description", "tags"]).map(
              (g) => `skills: ${g}`,
            ),
          );
        const interfaces = list(d?.supportedInterfaces).filter((i) =>
          absolute(i.url),
        );
        const unsure = [];
        let locked = false;
        let spoke = false;
        for (const i of interfaces
          .filter((x) => /^jsonrpc$/i.test(x.protocolBinding ?? ""))
          .slice(0, 2)) {
          const r = await a2aAnswers(ctx, i.url);
          if (r.error) errors.push(`${i.url} ${r.error}`);
          else if (r.unsure) unsure.push(`${i.url}: ${r.unsure}`);
          else if (r.auth) locked = true;
          else spoke = true;
        }
        errors.push(
          ...(await reachable(
            ctx,
            interfaces.map((i) => i.url),
          )),
        );
        return {
          errors: [...new Set(errors)],
          unsure,
          ok: spoke
            ? "The card is valid, and its endpoint speaks A2A"
            : "The agent card is valid",
          left:
            !spoke && !errors.length && !unsure.length
              ? locked
                ? "Send a message with an account; the endpoint asks for authorisation."
                : "Try the endpoint with an A2A client; it offers no JSON-RPC binding."
              : null,
        };
      },
    }),
  },
  "agent-name-service": {
    auto: "partial",
    left: "Verify the badge against the transparency log.",
    needs: "dns",
    async run(ctx) {
      const answers = await Promise.all(
        ["_ans-badge", "_ans"].map((n) =>
          ctx.dns.query(`${n}.${ctx.host}`, "TXT"),
        ),
      );
      if (answers.every((a) => !a)) return unknown("DNS lookup failed");
      const records = answers.flatMap((a) => a?.records ?? []);
      return records.length
        ? pass("ANS records are published", records)
        : na("No ANS records");
    },
  },
  "agent-readiness-overview": {
    auto: "full",
    note: "The other topics in this category go deeper; this one only sums up the basics.",
    async run(ctx) {
      const words = ctx.home.$("body").clone();
      words.find("script,style,noscript,template").remove();
      const concerns = [
        words.text().replace(/\s+/g, " ").trim().length < 200 &&
          "The HTML the server returns holds hardly any content",
        !ctx.pages.some(
          (p) => p.$('script[type="application/ld+json"]').length,
        ) && "No structured data",
        !ctx.pages.some((p) => p.$("main,article").length) &&
          "No <main> or <article> to find the content by",
        ctx.robotsRes.status !== 200 && "No robots.txt",
      ].filter(Boolean);
      return verdict({
        concerns,
        ok: "Content in the HTML, structured data, landmarks and robots.txt",
      });
    },
  },
  "agent-skills-discovery": {
    auto: "full",
    note: "Whether a skill helps shows only when an agent uses it.",
    async run(ctx) {
      const path = "/.well-known/agent-skills/index.json";
      const doc = await json(ctx, path);
      // Recommended, but only for sites with something to teach an agent.
      if (doc.state === "absent") return na("No Agent Skills published");
      if (doc.state === "invalid") return fail(`${path} is not valid JSON`);
      if (doc.state !== "ok") return blocked(path, doc);
      const skills = list(doc.data?.skills);
      const errors = [];
      const unsure = [];
      if (!skills.length) errors.push("The index lists no skills");
      for (const s of skills)
        errors.push(
          ...requireKeys(s, [
            "name",
            "type",
            "description",
            "url",
            "digest",
          ]).map((e) => `${s.name}: ${e}`),
        );
      for (const s of skills
        .filter((x) => typeof x.url === "string")
        .slice(0, 10)) {
        if (!URL.canParse(s.url, doc.res.url)) {
          errors.push(`${s.name}: url is not valid`);
          continue;
        }
        const res = await ctx.http.follow(new URL(s.url, doc.res.url).href);
        const problem = trouble(res);
        if (problem)
          (problem === "broken" ? errors : unsure).push(
            `${s.name}: ${answers(s.url, res)}`,
          );
        else if (
          `sha256:${createHash("sha256").update(res.body).digest("hex")}` !==
          s.digest
        )
          errors.push(`${s.name}: the digest does not match the file`);
        else if (s.type === "skill-md") {
          const data = frontMatter(res.text);
          if (!data?.name || !data?.description)
            errors.push(
              `${s.name}: SKILL.md lacks front matter with a name and a description`,
            );
          else if (data.name !== s.name)
            errors.push(`${s.name}: SKILL.md calls itself "${data.name}"`);
        }
      }
      return verdict({
        errors,
        concerns: [
          !doc.data?.$schema && "No $schema",
          !doc.res.headers["access-control-allow-origin"] &&
            "No Access-Control-Allow-Origin, so browser-based agents cannot read it",
        ].filter(Boolean),
        unsure,
        ok: `${count(skills.length, "skill")}, digests and front matter match`,
      });
    },
  },
  "agentic-commerce-protocol": {
    auto: "partial",
    left: "Run a test checkout with a compatible agent.",
    run: jsonDocument({
      path: "/.well-known/acp.json",
      absent: "No ACP document; only relevant to shops",
      validate: (d) => [
        ...requireKeys(d, [
          "protocol",
          "api_base_url",
          "transports",
          "capabilities",
        ]),
        ...(d?.protocol?.name === "acp" ? [] : ['protocol.name is not "acp"']),
        ...(/^\d{4}-\d\d-\d\d$/.test(d?.protocol?.version ?? "")
          ? []
          : ["protocol.version is not a date"]),
        ...(/^https:/.test(d?.api_base_url ?? "")
          ? []
          : ["api_base_url is not an HTTPS URL"]),
      ],
    }),
  },
  "agentic-resource-discovery": {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/ai-catalog.json",
      absent: "No AI Catalog",
      validate: async (d, ctx) => {
        const entries = list(d?.entries);
        const errors = requireKeys(d, ["specVersion", "entries"]);
        for (const e of entries) {
          errors.push(...requireKeys(e, ["identifier", "displayName"]));
          if (!e.type && !e.mediaType)
            errors.push(`${e.identifier}: no media type`);
          if (!e.url && !e.data)
            errors.push(`${e.identifier}: neither url nor data`);
        }
        errors.push(
          ...(await reachable(
            ctx,
            entries.map((e) => absolute(e.url)).filter(Boolean),
          )),
        );
        // A key served from the same place as the catalogue is changed by
        // whoever changes the catalogue, so the signature proves nothing.
        const signed = [d, ...entries].filter((e) => e?.trustManifest);
        const own = signed.filter((e) => {
          const keys =
            JSON.stringify(e.trustManifest).match(
              /https:\/\/[^"\\]*(jwks|did\.json|keys?)[^"\\]*/gi,
            ) ?? [];
          return keys.length && keys.every((k) => ctx.isFirstParty(k));
        });
        return {
          errors,
          concerns: own.length
            ? [
                "The signature is checked with a key from this same site, so it proves nothing",
              ]
            : [],
          ok: `${count(entries.length, "entry", "entries")}, all reachable`,
        };
      },
    }),
  },
  "auth-md": {
    auto: "partial",
    left: "Follow each documented registration method in a test environment.",
    async run(ctx) {
      const doc = await text(ctx, "/auth.md");
      if (doc?.blocked) return blocked("/auth.md", doc);
      if (!doc)
        return na(
          "No /auth.md; only relevant to services agents register with",
        );
      return /^#\s+\S/m.test(doc.res.text)
        ? pass("/auth.md is readable Markdown")
        : fail("/auth.md has no Markdown heading");
    },
  },
  "content-signals": {
    auto: "full",
    run(ctx) {
      const signals = ctx.robots.groups.flatMap((g) => g.signals);
      const outside = ctx.robots.orphans.filter((l) =>
        /^content-signal/i.test(l),
      );
      if (!signals.length && !outside.length)
        return na("No Content-Signal in robots.txt");
      const errors = outside.map((l) => `Outside any User-agent group: ${l}`);
      for (const { key, value } of signals) {
        if (key !== "content-signal")
          errors.push(`The directive is "${key}", not "Content-Signal"`);
        for (const part of value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean))
          if (!/^(search|ai-input|ai-train)\s*=\s*(yes|no)$/i.test(part))
            errors.push(`Not a valid signal: ${part}`);
      }
      return verdict({ errors, ok: signals.map((s) => s.value).join("; ") });
    },
  },
  "dns-aid": {
    auto: "full",
    needs: "dns",
    async run(ctx) {
      const zone = ctx.host.replace(/^www\./, "");
      const found = [];
      let answered = 0;
      for (const label of ["_index", "_mcp", "_a2a"])
        for (const type of ["HTTPS", "SVCB"]) {
          const res = await ctx.dns.query(`${label}._agents.${zone}`, type);
          if (res) answered++;
          if (res?.records.length)
            found.push({
              name: `${label}._agents.${zone}`,
              secure: res.secure,
              // "1 target.example. alpn=…"; a target of "." is the name itself.
              target: res.records[0].split(/\s+/)[1]?.replace(/\.$/, ""),
            });
        }
      if (!answered) return unknown("DNS lookup failed");
      if (!found.length) return na("No records under _agents");
      const targets = [
        ...new Set(found.map((f) => f.target).filter((t) => t?.includes("."))),
      ];
      const tries = await Promise.all(
        targets.map(async (t) => [t, await ctx.http.get(`https://${t}/`)]),
      );
      return verdict({
        concerns: found
          .filter((f) => !f.secure)
          .map((f) => `${f.name} is not DNSSEC-signed`),
        unsure: tries
          .filter(([, res]) => !res.status)
          .map(([t, res]) => answers(t, res)),
        ok: `${found.map((f) => f.name).join(", ")}, signed${targets.length ? `; ${targets.join(", ")} answers` : ""}`,
      });
    },
  },
  "link-headers": {
    auto: "full",
    run(ctx, t) {
      const useful = ctx.home.linkHeader.filter(
        (l) =>
          !l.rel.every((r) =>
            /^(preload|preconnect|modulepreload|dns-prefetch|prefetch|stylesheet)$/.test(
              r,
            ),
          ),
      );
      if (!useful.length)
        return t.missing(
          ctx.home.linkHeader.length
            ? "The Link header only carries loading hints"
            : "No Link header on the home page",
        );
      const errors = useful
        .filter((l) => !URL.canParse(l.href))
        .map((l) => `Not a usable URL: ${l.href}`);
      const odd = useful
        .flatMap((l) => l.rel)
        .filter((r) => !RELS.has(r) && !/^https?:/.test(r));
      return verdict({
        errors,
        concerns: [...new Set(odd)].map(
          (r) => `rel="${r}" is not a registered relation`,
        ),
        ok: `Advertises ${[...new Set(useful.flatMap((l) => l.rel))].join(", ")}`,
      });
    },
  },
  "llms-txt": {
    auto: "partial",
    left: "Judge whether it points at the content that matters.",
    async run(ctx, t) {
      const doc = await text(ctx, "/llms.txt");
      const link = ctx.pages
        .flatMap((p) => p.rel("describedby"))
        .find((l) => /llms\.txt$/.test(strip(l.href)));
      if (doc?.blocked) return blocked("/llms.txt", doc);
      const res = doc?.res ?? (link && (await ctx.http.follow(link.href)));
      if (!res || res.status !== 200) return t.missing("No /llms.txt");
      const body = res.text.replace(/^\uFEFF/, "").trim();
      const type = res.headers["content-type"] ?? "";
      const links = [...body.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]);
      const errors = [];
      if (!/^#\s+\S/.test(body)) errors.push("Does not start with a # title");
      const relative = links.filter(
        (l) => !URL.canParse(l) && !l.startsWith("#"),
      );
      const base = body.match(/^Base URL:\s*(https?:\S+)/im)?.[1];
      if (relative.length && !base)
        errors.push(
          `Relative links without a Base URL line, e.g. ${relative[0]}`,
        );
      const targets = links
        .filter((l) => URL.canParse(l, base ?? res.url))
        .map((l) => new URL(l, base ?? res.url).href.split("#")[0])
        .filter((l) => /^https?:/.test(l));
      const sample = chooseSample([...new Set(targets)], 15);
      const checked = await probe(ctx, sample, { limit: 15 });
      errors.push(...checked.errors.map((e) => `Dead link: ${e}`));
      return verdict({
        errors,
        concerns: [
          !/^>\s*\S/m.test(body) && "No > summary",
          !links.length && "No links",
          !/^text\/(markdown|plain)/i.test(type) && `Served as "${type}"`,
          !link && 'Not advertised with rel="describedby"',
        ].filter(Boolean),
        ok: `Well-formed, advertised with rel="describedby", ${count(links.length, "link")}; ${sample.length - checked.unsure.length} of the ${sample.length} tried work`,
      });
    },
  },
  "llms-full-txt": {
    auto: "full",
    async run(ctx) {
      const doc = await text(ctx, "/llms-full.txt");
      if (doc?.blocked) return blocked("/llms-full.txt", doc);
      if (!doc) return na("No /llms-full.txt");
      const { res } = doc;
      const size = `${Math.round(res.body.length / 1024)} KB`;
      if (res.truncated)
        return warn("Larger than 5 MB, more than most agents will read");
      if (!/^#\s/m.test(res.text))
        return warn(`${size}, but without Markdown headings`);
      // The opening words of each article show whether it is in there, and
      // whether that is the current version.
      const whole = words(res.text);
      const gone = ctx.pages.filter((p) => {
        if (p.url === ctx.home.url) return false;
        const lines = prose(p);
        return lines.length > 2 && !lines.some((l) => whole.includes(words(l)));
      });
      const inside = ctx.pages.length - 1 - gone.length;
      // It may be meant to hold only part of the site.
      if (inside < 1 && gone.length)
        return leaving(
          pass(`Markdown, ${size}`),
          "Check that it is complete and current; none of the sampled pages was recognised in it.",
        );
      return verdict({
        concerns: gone.map(
          (p) => `The text of ${p.url} is not in /llms-full.txt`,
        ),
        ok: `Markdown, ${size}${inside > 0 ? `, holding the current text of ${count(inside, "sampled page")}` : ""}`,
      });
    },
  },
  "machine-readable-formats": {
    auto: "full",
    note: "Which content deserves a typed format is your decision.",
    async run(ctx, t) {
      const found = new Map();
      for (const l of [
        ...feedsOf(ctx),
        ...ctx.pages.flatMap((p) => p.rel("alternate")),
      ])
        if (/markdown|json|csv|calendar|rss|atom/.test(l.params.type ?? ""))
          if (!found.has(l.params.type)) found.set(l.params.type, l.href);
      if (!found.size)
        return t.missing("No feed, JSON or Markdown alternative is announced");
      const errors = [];
      const unsure = [];
      for (const [type, href] of found) {
        const res = await ctx.http.follow(href);
        const problem = trouble(res);
        if (problem)
          (problem === "broken" ? errors : unsure).push(answers(href, res));
        else if (/text\/html/i.test(res.headers["content-type"] ?? ""))
          errors.push(`${href} is announced as ${type}, but is HTML`);
        else if (/json/.test(type))
          try {
            JSON.parse(res.text);
          } catch {
            errors.push(`${href} is not valid JSON`);
          }
      }
      return verdict({
        errors,
        unsure,
        ok: `Announced and readable: ${[...found.keys()].join(", ")}`,
      });
    },
  },
  "markdown-source-endpoints": {
    auto: "full",
    async run(ctx, t) {
      const pages = ctx.pages.length > 1 ? ctx.pages.slice(1, 4) : ctx.pages;
      const results = [];
      for (const p of pages) results.push(await markdownOf(p, ctx));
      const errors = results.map((r) => r.error).filter(Boolean);
      const found = new Set(results.flatMap((r) => r.found ?? []));
      if (!errors.length && !found.size)
        return t.missing("No Markdown version of the pages checked");
      const concerns = pages.flatMap((p, i) => {
        const body = results[i].body;
        const lines = prose(p);
        if (!body || lines.length < 3) return [];
        const whole = words(body);
        const gone = lines.filter((l) => !whole.includes(words(l)));
        return gone.length > lines.length / 3
          ? [
              `${p.url}: ${gone.length} of ${lines.length} paragraphs are missing from the Markdown, such as "${gone[0].slice(0, 80)}"`,
            ]
          : [];
      });
      return verdict({
        errors,
        concerns,
        ok: `Markdown is available ${[...found].join(", ")}, and says what the page says`,
      });
    },
  },
  "mcp-and-tool-discovery": {
    auto: "full",
    note: "The scanner lists the tools, but never calls one.",
    async run(ctx) {
      const linked = ctx.home.rel("mcp")[0]?.href;
      return jsonDocument({
        path: linked ?? "/.well-known/mcp/server-card.json",
        absent: linked ? undefined : "No MCP server card",
        async validate(d, _, doc) {
          const errors = requireKeys(d, ["name", "version"]);
          const concerns = linked
            ? []
            : ['The server card is not advertised with rel="mcp"'];
          const endpoint = endpointIn(d, doc.res.url);
          if (!endpoint)
            return {
              errors,
              concerns,
              left: "Connect an MCP client; the card names no HTTP endpoint the scanner could try.",
            };
          const r = await mcpTools(ctx, endpoint);
          if (r.unreachable)
            return { errors, concerns, unsure: [`${endpoint}: ${r.error}`] };
          if (r.auth)
            return {
              errors,
              concerns,
              ok: `${endpoint} asks for authorisation`,
              left: "Connect an MCP client with an account and list the tools.",
            };
          if (r.error) errors.push(`${endpoint}: ${r.error}`);
          for (const tool of r.tools ?? []) {
            errors.push(
              ...requireKeys(tool, ["name", "inputSchema"]).map(
                (e) => `Tool ${tool?.name}: ${e}`,
              ),
            );
            if (!tool?.description)
              concerns.push(`Tool ${tool?.name} has no description`);
          }
          return {
            errors,
            concerns,
            ok: `${endpoint} speaks MCP ${r.version} and offers ${count(r.tools?.length ?? 0, "tool")}: ${(r.tools ?? []).map((x) => x.name).join(", ")}`,
          };
        },
      })(ctx, { missing: fail });
    },
  },
  nlweb: {
    auto: "full",
    async run(ctx) {
      const link = ctx.pages.flatMap((p) => p.rel("nlweb"))[0];
      if (!link) return na("No NLWeb endpoint advertised");
      const url = new URL(link.href);
      url.searchParams.set("query", "What is this site about?");
      url.searchParams.set("streaming", "false");
      const res = await ctx.http.follow(url.href);
      const problem = trouble(res);
      if (problem)
        return problem === "broken"
          ? fail(answers(link.href, res))
          : unknown(answers(link.href, res));
      let data;
      try {
        data = JSON.parse(res.text);
      } catch {
        return fail(
          `${link.href} answers a question as "${res.headers["content-type"]}", not JSON`,
        );
      }
      const cited = [
        ...new Set(
          [...JSON.stringify(data).matchAll(/"(https?:\/\/[^"\\\s]+)"/g)]
            .map((m) => m[1])
            .filter((u) => URL.canParse(u) && ctx.isFirstParty(u)),
        ),
      ];
      if (!cited.length)
        return warn("It answers a question, but cites no page of this site");
      const { errors, unsure } = await probe(ctx, cited, { limit: 5 });
      return verdict({
        errors: errors.map((e) => `A cited source is gone: ${e}`),
        unsure,
        ok: `Answers a question in JSON, citing ${count(cited.length, "page")}`,
      });
    },
  },
  "okf-bundle": {
    auto: "full",
    async run(ctx) {
      const doc = await text(ctx, "/okf/index.md");
      if (doc?.blocked) return blocked("/okf/index.md", doc);
      if (!doc) return na("No OKF bundle at /okf/");
      const errors = [];
      const unsure = [];
      const concerns = [];
      if (!frontMatter(doc.res.text)?.okf_version)
        concerns.push("/okf/index.md does not declare an okf_version");
      const linksIn = (res) =>
        [...res.text.matchAll(/\]\(([^)\s#]+)/g)]
          .map((m) => m[1])
          .filter((l) => URL.canParse(l, res.url))
          .map((l) => new URL(l, res.url).href)
          .filter((l) => l.startsWith(`${ctx.origin}/okf/`));
      // Directories list their concepts in an index of their own.
      const all = new Set(linksIn(doc.res));
      for (const dir of [...all]
        .filter((l) => /\/(index\.md)?$/.test(l))
        .slice(0, 4)) {
        const res = await ctx.http.follow(dir.replace(/\/$/, "/index.md"));
        if (res.status === 200) linksIn(res).forEach((l) => all.add(l));
      }
      const concepts = chooseSample(
        [...all].filter(
          (l) => l.endsWith(".md") && !/\/(index|log)\.md$/.test(l),
        ),
        10,
      );
      for (const url of concepts) {
        const res = await ctx.http.follow(url);
        const problem = trouble(res);
        if (problem)
          (problem === "broken" ? errors : unsure).push(answers(url, res));
        else {
          const data = frontMatter(res.text);
          if (!data) errors.push(`${url}: no readable front matter`);
          else if (!data.type) errors.push(`${url}: "type" is missing`);
        }
      }
      if (!concepts.length) errors.push("The root index leads to no concept");
      return verdict({
        errors,
        concerns,
        unsure,
        ok: `The version is declared, and ${count(concepts.length, "sampled concept")} parse`,
      });
    },
  },
  "robots-for-ai-crawlers": {
    auto: "full",
    note: "Confirm the choices match your content policy.",
    run(ctx, t) {
      if (ctx.robotsRes.status !== 200)
        return t.missing(`No robots.txt (${ctx.robotsRes.status})`);
      const named = ctx.robots.groups.flatMap((g) => g.agents);
      const found = AI_CRAWLERS.filter((a) => named.includes(a.toLowerCase()));
      return found.length
        ? pass(`Explicit rules for ${found.join(", ")}`)
        : t.missing("robots.txt names no AI crawler");
    },
  },
  schemamap: {
    auto: "full",
    async run(ctx) {
      const link = ctx.pages.flatMap((p) => p.rel("schemamap"))[0];
      const doc = await text(ctx, link?.href ?? "/schemamap.xml");
      if (!doc)
        return link
          ? fail(`${link.href} is advertised but missing`)
          : na("No schemamap");
      if (doc.blocked) return blocked("schemamap", doc);
      const $ = cheerio.load(doc.res.text, { xml: true });
      const entries = $("resource")
        .toArray()
        .map((el) => ({
          loc: $(el).children("loc").text().trim(),
          jsonld: $(el).children("jsonld").text().trim(),
        }));
      if (!entries.length) return fail("The schemamap lists no resources");
      const errors = [];
      const unsure = [];
      const byUrl = new Map(ctx.pages.map((p) => [p.url, p]));
      const known = entries.filter((e) => byUrl.has(e.loc));
      const sample = (known.length ? known : entries).slice(0, 5);
      for (const e of sample) {
        if (!URL.canParse(e.jsonld)) {
          errors.push(`${e.loc}: no <jsonld> URL`);
          continue;
        }
        const res = await ctx.http.follow(e.jsonld);
        const problem = trouble(res);
        if (problem) {
          (problem === "broken" ? errors : unsure).push(answers(e.jsonld, res));
          continue;
        }
        try {
          const types = (v) =>
            new Set(
              [...JSON.stringify(v).matchAll(/"@type":"([^"]+)"/g)].map(
                (m) => m[1],
              ),
            );
          const offered = types(JSON.parse(res.text));
          const page = byUrl.get(e.loc);
          const embedded = page ? types(jsonLd(page).nodes) : new Set();
          const gone = [...embedded].filter((x) => !offered.has(x));
          if (gone.length)
            errors.push(
              `${e.jsonld} lacks ${gone.join(", ")}, which the page has`,
            );
        } catch {
          errors.push(`${e.jsonld} is not valid JSON`);
        }
      }
      return verdict({
        errors,
        unsure,
        ok: `Lists ${count(entries.length, "resource")}; ${count(sample.length, "endpoint")} checked${known.length ? " against the page" : ""}`,
      });
    },
  },
  "search-for-agents": {
    auto: "full",
    async run(ctx) {
      const template = ctx.home.meta("agent:endpoint");
      if (!template) return na("No agent:endpoint hint");
      if (!template.includes("{query}"))
        return fail(`agent:endpoint has no {query}: ${template}`);
      const url = ctx.home.resolve(template.replace("{query}", "contact"));
      if (!url) return fail(`agent:endpoint is not a URL: ${template}`);
      const res = await ctx.http.follow(url);
      if (trouble(res))
        return trouble(res) === "broken"
          ? fail(answers(url, res))
          : unknown(answers(url, res));
      return isMarkdown(res)
        ? pass(`Answers in Markdown: ${template}`)
        : warn(`Answers as "${res.headers["content-type"]}", not Markdown`);
    },
  },
  "stable-urls": {
    auto: "full",
    run(ctx) {
      const errors = [
        ...ctx.broken.map(
          (b) =>
            `${b.inSitemap ? "In the sitemap" : "Linked"}, but ${answers(b.url, b)}`,
        ),
        ...ctx.pages
          .filter((p) => /[?&;](phpsessid|jsessionid|sid)=/i.test(p.url))
          .map((p) => `Session id in the URL: ${p.url}`),
      ];
      const old = ctx.history?.checked ?? [];
      const seen = old.filter((o) => o.problem !== "unsure");
      const gone = seen.filter((o) => o.problem === "broken");
      const lines = gone.map(
        (o) => `Worked in the past, now ${answers(o.url, o)}`,
      );
      // Some pages are rightly retired. A pattern of losses is the problem.
      const many = gone.length > 2 && gone.length > seen.length / 5;
      return leaving(
        verdict({
          errors: [...errors, ...(many ? lines : [])],
          concerns: many ? [] : lines,
          ok: seen.length
            ? `${count(seen.length, "URL")} from past years still lead somewhere`
            : "The links sampled work",
        }),
        !seen.length &&
          (ctx.history?.known === 0
            ? "The Internet Archive knows no older pages of this site; check old URLs from your analytics."
            : "Check that URLs from a year ago (analytics, backlinks) still work; the Internet Archive could not be asked."),
      );
    },
  },
  "structured-data-for-agents": {
    auto: "full",
    run(ctx, t) {
      const basics = structuredData(ctx, t);
      if (basics.result !== "pass") return basics;
      const thin = new Set();
      for (const p of ctx.pages)
        for (const n of jsonLd(p).nodes)
          for (const type of [n["@type"]].flat()) {
            const gone = (FACTS[type] ?? []).filter(
              (keys) => !keys.split("|").some((k) => n[k] !== undefined),
            );
            if (gone.length)
              thin.add(
                `${p.url}: ${type} without ${gone.map((k) => k.replaceAll("|", " or ")).join(", ")}`,
              );
          }
      return verdict({
        concerns: [...thin],
        ok: `${basics.message}, with the facts agents ask for`,
      });
    },
  },
  tdmrep: {
    auto: "full",
    async run(ctx) {
      const values = [];
      for (const p of ctx.pages) {
        const v = p.meta("tdm-reservation") ?? p.headers["tdm-reservation"];
        if (v != null)
          values.push([
            p.url,
            String(v).trim(),
            p.meta("tdm-policy") ?? p.headers["tdm-policy"],
          ]);
      }
      const doc = await json(ctx, "/.well-known/tdmrep.json");
      if (!values.length && doc.state === "absent")
        return na("No TDM reservation declared");
      if (doc.state === "invalid")
        return fail("/.well-known/tdmrep.json is not valid JSON");
      const errors = [];
      const concerns = [];
      if (doc.state === "ok") {
        if (!Array.isArray(doc.data))
          errors.push("tdmrep.json is not an array");
        for (const r of list(doc.data))
          values.push([
            r.location ?? "?",
            String(r["tdm-reservation"]),
            r["tdm-policy"],
          ]);
      }
      if (!values.length && !errors.length)
        return unknown("/.well-known/tdmrep.json could not be read");
      for (const [where, v, policy] of values) {
        if (!/^[01]$/.test(v))
          errors.push(`${where}: tdm-reservation is "${v}", not 0 or 1`);
        if (v === "1" && !policy)
          concerns.push(
            `${where}: reserved, but no tdm-policy says how to get a licence`,
          );
      }
      return verdict({
        errors,
        concerns,
        ok: `tdm-reservation: ${[...new Set(values.map((v) => v[1]))].join(", ")}`,
      });
    },
  },
  "universal-commerce-protocol": {
    auto: "partial",
    left: "Run a test checkout with a compatible agent.",
    async run(ctx) {
      const path = "/.well-known/ucp";
      const doc = await json(ctx, path, { noFollow: true });
      if (doc.res.status >= 300 && doc.res.status < 400) {
        const end = await json(ctx, path);
        return end.state === "ok" && isObject(end.data?.ucp)
          ? fail("The profile redirects, which UCP forbids")
          : na("No UCP profile; only relevant to shops");
      }
      if (doc.state === "absent")
        return na("No UCP profile; only relevant to shops");
      if (doc.state === "invalid") return fail(`${path} is not valid JSON`);
      if (doc.state !== "ok") return blocked(path, doc);
      const errors = requireKeys(doc.data?.ucp, [
        "version",
        "services",
        "capabilities",
      ]);
      const cc = parseCacheControl(doc.res.headers["cache-control"]);
      if (
        !cc.public ||
        !(Number(cc["max-age"]) >= 60) ||
        cc.private ||
        cc["no-store"] ||
        cc["no-cache"]
      )
        errors.push(
          `Cache-Control must be public with a max-age of 60 or more (${doc.res.headers["cache-control"] ?? "absent"})`,
        );
      return verdict({
        errors,
        ok: `Profile for UCP ${doc.data?.ucp?.version}`,
      });
    },
  },
  "web-bot-auth": {
    auto: "partial",
    left: "Send a signed request and check that your edge verifies it. Whether a site verifies signatures is not visible from outside.",
    run: jsonDocument({
      path: "/.well-known/http-message-signatures-directory",
      absent: "No key directory; only bot operators publish one",
      contentType: /application\/http-message-signatures-directory\+json/i,
      validate: (d) =>
        list(d?.keys).length ? [] : ["The directory holds no keys"],
    }),
  },
  webmcp: {
    auto: "partial",
    left: "Call each tool from a browser agent.",
    run(ctx) {
      const forms = ctx.pages.flatMap((p) => p.$("form[toolname]").toArray());
      const tools = (ctx.browser?.widgets ?? []).flatMap((w) =>
        w.tools.map((x) => ({ ...x, url: w.url })),
      );
      const errors = [
        ...forms
          .filter((f) => !f.attribs.tooldescription)
          .map(
            (f) =>
              `The form tool "${f.attribs.toolname}" has no tooldescription`,
          ),
        ...tools.flatMap((x) =>
          ["name", "description"]
            .filter((k) => !x[k])
            .map((k) => `${x.url}: tool "${x.name}" has no ${k}`),
        ),
      ];
      if (errors.length) return fail(errors[0], errors.slice(1));
      const names = [
        ...new Set([
          ...forms.map((f) => f.attribs.toolname),
          ...tools.map((x) => x.name),
        ]),
      ];
      return names.length ||
        /(modelContext|toolManager)[\s\S]{0,400}registerTool|registerTool[\s\S]{0,400}(modelContext|toolManager)/.test(
          ctx.js,
        )
        ? pass(
            `Tools are registered for in-browser agents${names.length ? `: ${names.join(", ")}` : ""}`,
          )
        : na("No WebMCP tools");
    },
  },
};
