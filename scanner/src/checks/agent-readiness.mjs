import { createHash } from "node:crypto";
import { parseCacheControl } from "../parse.mjs";
import {
  answers,
  count,
  fail,
  isObject,
  json,
  jsonDocument,
  manual,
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
import { structuredData } from "./seo.mjs";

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

async function markdownOf(page, ctx) {
  const out = [];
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
    if (isMarkdown(res)) out.push("linked with rel=alternate");
    else if (trouble(res) !== "unsure")
      return {
        error: `${page.url}: the Markdown alternate ${link.href} answers ${res.status || res.error} as "${res.headers["content-type"]}"`,
      };
  }
  if (new URL(page.url).pathname !== "/") {
    const res = await ctx.http.get(page.url.replace(/(\/|\.html?)?$/, ".md"));
    if (isMarkdown(res)) out.push("at .md");
  }
  const res = await ctx.http.get(page.url, {
    fresh: true,
    headers: { accept: "text/markdown" },
  });
  const vary = /\baccept\b(?!-)/i.test(res.headers.vary ?? "");
  if (isMarkdown(res)) {
    out.push("through content negotiation");
    if (!vary)
      return {
        found: out,
        error: `${page.url}: Accept is negotiated, but Vary does not say so`,
      };
  }
  return { found: out };
}
const strip = (href) => (URL.canParse(href) ? new URL(href).pathname : href);

export default {
  "a2a-agent-cards": {
    auto: "partial",
    left: "Send a message to the endpoint from an A2A client.",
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
        return [
          ...errors,
          ...(await reachable(
            ctx,
            list(d?.supportedInterfaces)
              .map((i) => absolute(i.url))
              .filter(Boolean),
          )),
        ];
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
    auto: "partial",
    left: "See the other topics in this category; this one only sums up the basics.",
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
    auto: "partial",
    left: "Load a skill in an agent and try it.",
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
      }
      return verdict({
        errors,
        concerns: [
          !doc.data?.$schema && "No $schema",
          !doc.res.headers["access-control-allow-origin"] &&
            "No Access-Control-Allow-Origin, so browser-based agents cannot read it",
        ].filter(Boolean),
        unsure,
        ok: `${count(skills.length, "skill")}, digests match`,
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
    auto: "partial",
    left: "If the catalogue is signed, check where the key lives.",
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
        return [
          ...errors,
          ...(await reachable(
            ctx,
            entries.map((e) => absolute(e.url)).filter(Boolean),
          )),
        ];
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
    auto: "partial",
    left: "Connect to the advertised endpoints.",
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
            });
        }
      if (!answered) return unknown("DNS lookup failed");
      if (!found.length) return na("No records under _agents");
      const open = found.filter((f) => !f.secure);
      return open.length
        ? warn(`${open[0].name} is not DNSSEC-signed`)
        : pass(`${found.map((f) => f.name).join(", ")}, signed`);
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
      if (relative.length && !/^Base URL:\s*https?:/im.test(body))
        errors.push(
          `Relative links without a Base URL line, e.g. ${relative[0]}`,
        );
      return verdict({
        errors,
        concerns: [
          !/^>\s*\S/m.test(body) && "No > summary",
          !links.length && "No links",
          !/^text\/(markdown|plain)/i.test(type) && `Served as "${type}"`,
          !link && 'Not advertised with rel="describedby"',
        ].filter(Boolean),
        ok: `Well-formed, ${count(links.length, "link")}, advertised with rel="describedby"`,
      });
    },
  },
  "llms-full-txt": {
    auto: "partial",
    left: "Check it is complete and current.",
    async run(ctx) {
      const doc = await text(ctx, "/llms-full.txt");
      if (doc?.blocked) return blocked("/llms-full.txt", doc);
      if (!doc) return na("No /llms-full.txt");
      const { res } = doc;
      const size = `${Math.round(res.body.length / 1024)} KB`;
      return res.truncated
        ? warn("Larger than 5 MB, more than most agents will read")
        : /^#\s/m.test(res.text)
          ? pass(`Markdown, ${size}`)
          : warn(`${size}, but without Markdown headings`);
    },
  },
  "machine-readable-formats": {
    auto: "partial",
    left: "Decide which content deserves a typed format.",
    async run(ctx, t) {
      const found = new Set(feedsOf(ctx).map((f) => f.params.type));
      for (const p of ctx.pages)
        for (const l of p.rel("alternate"))
          if (/markdown|json|csv|calendar/.test(l.params.type ?? ""))
            found.add(l.params.type);
      return found.size
        ? pass(`Announced: ${[...found].join(", ")}`)
        : t.missing("No feed, JSON or Markdown alternative is announced");
    },
  },
  "markdown-source-endpoints": {
    auto: "partial",
    left: "Compare a Markdown version with its page.",
    async run(ctx, t) {
      const pages = ctx.pages.length > 1 ? ctx.pages.slice(1, 3) : ctx.pages;
      const results = [];
      for (const p of pages) results.push(await markdownOf(p, ctx));
      const errors = results.map((r) => r.error).filter(Boolean);
      const found = new Set(results.flatMap((r) => r.found ?? []));
      if (!errors.length && !found.size)
        return t.missing("No Markdown version of the pages checked");
      return verdict({
        errors,
        ok: `Markdown is available ${[...found].join(", ")}`,
      });
    },
  },
  "mcp-and-tool-discovery": {
    auto: "partial",
    left: "Connect an MCP client and call each tool.",
    async run(ctx) {
      const linked = ctx.home.rel("mcp")[0]?.href;
      const outcome = await jsonDocument({
        path: linked ?? "/.well-known/mcp/server-card.json",
        absent: linked ? undefined : "No MCP server card",
        validate: (d) => requireKeys(d, ["name", "version"]),
      })(ctx, { missing: fail });
      if (outcome.result !== "pass" || linked) return outcome;
      return warn(
        'The server card is valid, but not advertised with rel="mcp"',
      );
    },
  },
  nlweb: {
    auto: "partial",
    left: "Ask it a question and check the sources it cites.",
    async run(ctx) {
      const link = ctx.pages.flatMap((p) => p.rel("nlweb"))[0];
      if (!link) return na("No NLWeb endpoint advertised");
      const res = await ctx.http.follow(link.href);
      if (!res.status) return unknown(answers(link.href, res));
      return [404, 410].includes(res.status)
        ? fail(answers(link.href, res))
        : pass(`Advertised at ${link.href}`);
    },
  },
  "okf-bundle": {
    auto: "partial",
    left: "Check that the concepts' front matter parses.",
    async run(ctx) {
      const doc = await text(ctx, "/okf/index.md");
      if (doc?.blocked) return blocked("/okf/index.md", doc);
      if (!doc) return na("No OKF bundle at /okf/");
      return /^---\r?\n[\s\S]*?okf_version\s*:/.test(doc.res.text)
        ? pass("The root index declares its okf_version")
        : warn("/okf/index.md does not declare an okf_version");
    },
  },
  "robots-for-ai-crawlers": {
    auto: "partial",
    left: "Confirm the choices match your content policy.",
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
    auto: "partial",
    left: "Compare a JSON-LD endpoint with its page.",
    async run(ctx) {
      const link = ctx.pages.flatMap((p) => p.rel("schemamap"))[0];
      const doc = await text(ctx, link?.href ?? "/schemamap.xml");
      if (!doc)
        return link
          ? fail(`${link.href} is advertised but missing`)
          : na("No schemamap");
      if (doc.blocked) return blocked("schemamap", doc);
      return /<schemamap\b|<resource\b/.test(doc.res.text)
        ? pass("A schemamap is published")
        : fail("The schemamap lists no resources");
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
    auto: "partial",
    left: "Check that URLs from a year ago (analytics, backlinks, archive.org) still work.",
    run(ctx) {
      const errors = ctx.broken.map(
        (b) =>
          `${b.inSitemap ? "In the sitemap" : "Linked"}, but ${answers(b.url, b)}`,
      );
      if (errors.length) return fail(errors[0], errors.slice(1));
      const session = ctx.pages.filter((p) =>
        /[?&;](phpsessid|jsessionid|sid)=/i.test(p.url),
      );
      return session.length
        ? fail(`Session ids in URLs: ${session[0].url}`)
        : manual("The links sampled work; history needs an older list of URLs");
    },
  },
  "structured-data-for-agents": {
    auto: "partial",
    left: "Check that the facts are complete: price, author, dates, opening hours.",
    run: structuredData,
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
      const bare = forms.filter((f) => !f.attribs.tooldescription);
      if (bare.length)
        return fail(
          `The form tool "${bare[0].attribs.toolname}" has no tooldescription`,
        );
      return forms.length ||
        /(modelContext|toolManager)[\s\S]{0,400}registerTool|registerTool[\s\S]{0,400}(modelContext|toolManager)/.test(
          ctx.js,
        )
        ? pass("Tools are registered for in-browser agents")
        : na("No WebMCP tools");
    },
  },
};
