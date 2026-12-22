// The documents and endpoints few sites publish, once right and once wrong.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { fieldData, oldUrls } from "../src/outside.mjs";
import { checks } from "../src/checks/index.mjs";
import { missingFor } from "../src/outcome.mjs";
import { scan } from "../src/scan.mjs";
import { serve } from "./fixtures.mjs";
import { expect, noCrash, outcomes, topics } from "./helpers.mjs";

const json = (data, type = "application/json", headers = {}) => ({
  headers: { "content-type": type, ...headers },
  body: JSON.stringify(data),
});
const text = (body, type = "text/markdown; charset=utf-8") => ({
  headers: { "content-type": type },
  body,
});
const EN =
  "The people who use this page want to know what it is for, and they have to be able to read it in the language that they expect to find here.";
const NL =
  "De mensen die deze pagina gebruiken willen weten waar het voor is, en ze moeten het kunnen lezen in de taal die ze hier ook verwachten te vinden.";
const skill = "---\nname: demo\ndescription: Shows how\n---\n# Demo\n";

const site = (good) => (origin) => {
  const pair = (path) =>
    `<link rel="alternate" hreflang="en" href="${origin}/en/${path}"><link rel="alternate" hreflang="nl" href="${origin}/nl/${path}"><link rel="alternate" hreflang="x-default" href="${origin}/en/${path}">`;
  const page = (path, lang, { alternates = true, body = "" } = {}) => ({
    headers: { "content-type": "text/html; charset=utf-8" },
    body: `<!doctype html><html lang="${lang}"><head><title>${path} in ${lang}</title><link rel="canonical" href="${origin}${path}">
${alternates ? pair(path.replace(/^\/(en|nl)\//, "")) : ""}
<link rel="mcp" href="/.well-known/mcp/server-card.json"><link rel="nlweb" href="/ask"><link rel="schemamap" href="/schemamap.xml">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article","headline":"${good ? "The headline" : "Another headline"}","datePublished":"2026-01-01"${good ? ',"author":{"@type":"Person","name":"A"}' : ""}},
{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home"},{"@type":"ListItem","position":2,"name":"The headline"}]}]}</script></head>
<body><header><a href="/en/a">Home</a> <a href="/en/b">B</a> <a href="/nl/a" hreflang="nl" lang="nl">Nederlands</a> <a href="/nl/b">B nl</a>${good || lang === "nl" ? '<a href="/en/a">Help</a>' : ""}</header>
<main>${good ? '<nav aria-label="Breadcrumb"><a href="/">Home</a> The headline</nav>' : '<nav aria-label="Breadcrumb">Somewhere else</nav>'}<h1>The headline</h1>${body}${Array.from({ length: 4 }, (_, i) => `<p>${i} ${lang === "nl" && good ? NL : EN}</p>`).join("")}</main>
<footer>${good || lang === "nl" ? "" : '<a href="/en/a">Help</a>'}</footer></body></html>`,
  });
  const md = `# The headline\n\n${Array.from({ length: 4 }, (_, i) => `${i} ${EN}`).join("\n\n")}\n`;
  const bad404 = `${origin}/nothing-here`;
  return {
    "/": { status: 302, headers: { location: "/en/a" } },
    "/en/a": page("/en/a", "en"),
    "/en/b": page("/en/b", "en"),
    "/nl/a": page("/nl/a", "nl"),
    "/nl/b": page("/nl/b", "nl", { alternates: good }),
    "/en/a.md": text(good ? md : "# Other\n\nNothing like it.\n"),
    "/en/b.md": text(good ? md : "# Other\n\nNothing like it.\n"),
    "/.well-known/mcp/server-card.json": json({
      name: "x",
      version: "1",
      remotes: [{ type: "streamable-http", url: `${origin}/mcp` }],
    }),
    "/mcp": json({
      jsonrpc: "2.0",
      id: 1,
      result: {
        tools: [
          good
            ? { name: "search", description: "Finds", inputSchema: {} }
            : { name: "search" },
        ],
      },
    }),
    "/.well-known/agent-card.json": json({
      name: "x",
      description: "d",
      version: "1",
      capabilities: {},
      defaultInputModes: ["text/plain"],
      defaultOutputModes: ["text/plain"],
      skills: [{ id: "a", name: "a", description: "a", tags: ["a"] }],
      supportedInterfaces: [
        {
          url: `${origin}/${good ? "a2a" : "nothing-here"}`,
          protocolBinding: "JSONRPC",
          protocolVersion: "1.0",
        },
      ],
    }),
    "/a2a": json({
      jsonrpc: "2.0",
      id: 1,
      error: { code: -32001, message: "" },
    }),
    "/ask": json({
      answer: "It is about this",
      sources: good ? [`${origin}/en/a`] : [],
    }),
    "/schemamap.xml": text(
      `<?xml version="1.0"?><schemamap><resource><loc>${origin}/en/a</loc><jsonld>${origin}/a.jsonld</jsonld></resource></schemamap>`,
      "application/xml",
    ),
    "/a.jsonld": json(
      {
        "@graph": [
          { "@type": "Article", author: { "@type": "Person" } },
          ...(good
            ? [
                {
                  "@type": "BreadcrumbList",
                  itemListElement: [{ "@type": "ListItem" }],
                },
              ]
            : []),
        ],
      },
      "application/ld+json",
    ),
    "/okf/index.md": text(
      '---\nokf_version: "0.2"\n---\n# Index\n\n[Topics](topics/index.md)\n',
    ),
    "/okf/topics/index.md": text("# Topics\n\n[One](one.md)\n"),
    "/okf/topics/one.md": text(
      good ? "---\ntype: check\n---\n# One\n" : "---\ntitle: One\n---\n# One\n",
    ),
    "/llms.txt": text(
      `# Site\n\n> Summary\n\n- [A](${origin}/en/a)\n- [B](${good ? `${origin}/en/b` : bad404})\n`,
    ),
    "/llms-full.txt": text(md + md.replaceAll(EN, NL)),
    "/.well-known/agent-skills/index.json": json(
      {
        $schema: "x",
        skills: [
          {
            name: good ? "demo" : "other",
            type: "skill-md",
            description: "d",
            url: "/.well-known/agent-skills/demo/SKILL.md",
            digest: `sha256:${createHash("sha256").update(skill).digest("hex")}`,
          },
        ],
      },
      "application/json",
      { "access-control-allow-origin": "*" },
    ),
    "/.well-known/agent-skills/demo/SKILL.md": text(skill),
    "/.well-known/ai-catalog.json": json({
      specVersion: "1",
      entries: [
        {
          identifier: "a",
          displayName: "A",
          type: "text/html",
          url: `${origin}/en/a`,
          ...(good
            ? {}
            : { trustManifest: { jwks: "https://127.0.0.1/jwks.json" } }),
        },
      ],
    }),
    "/.well-known/oauth-authorization-server": json({
      issuer: origin,
      response_types_supported: ["code"],
      authorization_endpoint: `${origin}/en/a`,
      jwks_uri: `${origin}/${good ? "jwks" : "nothing-here"}`,
    }),
    "/jwks": json({ keys: [{ kty: "EC" }] }),
    "/.well-known/oauth-protected-resource": json({
      resource: `${origin}/api`,
    }),
    "/api": {
      status: 401,
      headers: {
        "www-authenticate": good
          ? `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`
          : "Bearer",
      },
    },
    "/.well-known/passkey-endpoints": json({
      enroll: good ? `${origin}/en/a` : bad404,
    }),
    "/.well-known/change-password": {
      status: 302,
      headers: { location: good ? "/en/a" : "/nothing-here-either" },
    },
    "/.well-known/apple-app-site-association": json({
      applinks: {
        details: [{ appIDs: [good ? "ABCDE12345.com.x" : "com.x"] }],
      },
    }),
    "/.well-known/assetlinks.json": json([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.x",
          sha256_cert_fingerprints: [
            good ? Array(32).fill("AB").join(":") : "AB:CD",
          ],
        },
      },
    ]),
  };
};

const names = `mcp-and-tool-discovery a2a-agent-cards nlweb schemamap okf-bundle agent-skills-discovery
  agentic-resource-discovery markdown-source-endpoints structured-data structured-data-for-agents
  breadcrumbs hreflang language-switcher international-url-structure consistent-help
  oauth-authorization-server oauth-protected-resource passkey-endpoints
  apple-app-site-association assetlinks-json html-lang`;

test("documents that are right pass", async () => {
  const server = await serve(site(true));
  try {
    const report = await scan(server.origin, topics, {
      browser: false,
      dns: false,
      pages: 4,
    });
    noCrash(report);
    expect(report, { pass: `${names} change-password llms-full-txt` });
    assert.match(
      outcomes(report)["mcp-and-tool-discovery"].message,
      /offers 1 tool: search/,
    );
    assert.equal(outcomes(report)["mcp-and-tool-discovery"].left, null);
  } finally {
    await server.close();
  }
});

test("documents that are wrong do not", async () => {
  const server = await serve(site(false));
  try {
    const report = await scan(server.origin, topics, {
      browser: false,
      dns: false,
      pages: 4,
    });
    noCrash(report);
    expect(report, {
      fail: `mcp-and-tool-discovery a2a-agent-cards schemamap okf-bundle agent-skills-discovery
        breadcrumbs hreflang oauth-authorization-server passkey-endpoints llms-txt html-lang
        apple-app-site-association assetlinks-json`,
      warn: `nlweb markdown-source-endpoints structured-data structured-data-for-agents consistent-help
        oauth-protected-resource agentic-resource-discovery`,
    });
  } finally {
    await server.close();
  }
});

// What other services know about a site, played by a fake client.
const answers = (table) => ({
  get: async (url) => answers(table).follow(url),
  follow: async (url) => {
    const [, found] = Object.entries(table).find(([k]) => url.includes(k)) ?? [
      0,
      { status: 404 },
    ];
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      hops: [],
      url,
      ...found,
      text:
        typeof found.data === "string"
          ? found.data
          : JSON.stringify(found.data ?? {}),
    };
  },
});

test("app association files are compared with what Apple and Google hold", async () => {
  const run = async (slug, own, copy) => {
    const http = answers(copy);
    const outcome = await checks[slug].run(
      {
        http,
        host: "example.com",
        origin: "https://example.com",
        isLocal: false,
        get: (p) => answers({ [p]: { data: own } }).get(p),
        follow: (p) => answers({ [p]: { data: own } }).get(p),
      },
      { missing: missingFor("optional") },
    );
    return outcome.result;
  };
  const apple = { applinks: { details: [{ appIDs: ["ABCDE12345.com.x"] }] } };
  const cdn = "app-site-association.cdn-apple.com";
  const slug = "apple-app-site-association";
  assert.equal(await run(slug, apple, { [cdn]: { data: apple } }), "pass");
  assert.equal(
    await run(slug, apple, { [cdn]: { data: { applinks: {} } } }),
    "warn",
  );
  assert.equal(await run(slug, apple, { [cdn]: { status: 404 } }), "fail");
  assert.equal(await run(slug, apple, { [cdn]: { status: 503 } }), "pass");

  const google = [
    {
      relation: ["r"],
      target: { namespace: "web", site: "https://a.example" },
    },
  ];
  const api = "digitalassetlinks.googleapis.com";
  assert.equal(
    await run("assetlinks-json", google, {
      [api]: { data: { statements: [{}] } },
    }),
    "pass",
  );
  assert.equal(
    await run("assetlinks-json", google, {
      [api]: { data: { errorCode: ["X"] } },
    }),
    "fail",
  );
});

test("real visitors' numbers settle Core Web Vitals", async () => {
  const run = (field) =>
    checks["core-web-vitals"].run({
      field,
      browser: { vitals: { lcp: { time: 900 }, cls: 0 } },
    });
  assert.equal(run({ lcp: 2000, inp: 100, cls: 0.05 }).result, "pass");
  assert.equal(run({ lcp: 2000, inp: 100, cls: 0.05 }).left, null);
  assert.equal(run({ lcp: 3000, inp: 100, cls: 0.05 }).result, "warn");
  assert.equal(run({ lcp: 2000, inp: 900, cls: 0.05 }).result, "fail");
  assert.equal(run({ none: true }).result, "pass");
  assert.equal(run(null).left, undefined);

  const metric = (p75) => ({ percentiles: { p75 } });
  const http = answers({
    chromeuxreport: {
      data: {
        record: {
          metrics: {
            largest_contentful_paint: metric(1800),
            interaction_to_next_paint: metric(120),
            cumulative_layout_shift: metric("0.04"),
          },
        },
      },
    },
  });
  assert.deepEqual(
    await fieldData({ http, origin: "https://example.com" }, "key"),
    { lcp: 1800, inp: 120, cls: 0.04 },
  );
});

test("old addresses come from the Internet Archive", async () => {
  const http = answers({
    "web.archive.org": {
      data: [
        ["original"],
        ["https://example.com/kept"],
        ["https://example.com/lost"],
        ["https://example.com/style.css"],
      ],
    },
    "/kept": { status: 200 },
    "/lost": { status: 404 },
  });
  const found = await oldUrls(
    {
      http,
      host: "example.com",
      origin: "https://example.com",
      robots: { groups: [], sitemaps: [], orphans: [] },
    },
    "x",
  );
  const lost = found.checked.find((c) => c.url.endsWith("/lost"));
  const kept = found.checked.find((c) => c.url.endsWith("/kept"));
  assert.equal(lost.problem, "broken");
  assert.ok(!kept.problem);
  assert.ok(!found.checked.some((c) => c.url.endsWith(".css")));
});
