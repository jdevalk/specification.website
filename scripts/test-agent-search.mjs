import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { onRequest } from "../functions/_middleware.ts";
import { searchTool } from "../mcp/src/tools.ts";

const read = (file) => readFileSync(`dist/${file}`, "utf8");
const index = read("agent-search-index.json");
const pages = JSON.parse(index);
const endpoint = "https://specification.website/.well-known/search";
const assets = {
  fetch(url) {
    assert.equal(url, "https://specification.website/agent-search-index.json");
    return new Response(index);
  },
};

function search(params, method = "GET", binding = assets) {
  return onRequest({
    request: new Request(endpoint + params, { method }),
    env: { ASSETS: binding },
    next: () => assert.fail("Search fell through to static hosting"),
  });
}

test("unavailable index returns 503 and does not poison later requests", async () => {
  const res = await search("?q=llms.txt", "GET", {
    fetch: () => new Response(null, { status: 404 }),
  });
  assert.equal(res.status, 503);
});

test("Markdown search agrees with MCP and returns verifiable sources", async () => {
  for (const query of [
    "llms.txt",
    "content security policy",
    "aria-label",
    "entitymap",
    "search for agents",
  ]) {
    const res = await search("?q=" + encodeURIComponent(query));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^text\/markdown/);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
    const text = await res.text();
    const digest = createHash("sha256").update(text).digest("base64");
    assert.equal(res.headers.get("content-digest"), `sha-256=:${digest}:`);
    const { results } = searchTool(
      { pages, considered: [] },
      { query },
    ).structuredContent;
    assert.ok(results.length > 0 && results.length <= 5);
    assert.deepEqual(
      [...text.matchAll(/^## .*?\((https:[^)]+)\)$/gm)].map((m) => m[1]),
      results.map((r) => r.url),
    );
    for (const result of results) {
      if (result.excerpts.length)
        assert.ok(text.includes("    " + result.excerpts[0]));
      const source = new URL(result.mdUrl, result.url);
      assert.ok(text.includes(`[Markdown](${source.href})`));
      assert.ok(read(source.pathname.slice(1)).includes(result.title));
    }
  }
});

test("discovery is consistent and the browser manifest stays small", () => {
  const template = endpoint + "?q={query}";
  assert.ok(
    read("index.html").includes(`name="agent:endpoint" content="${template}"`),
  );
  assert.ok(read("llms.txt").includes(template));
  assert.ok(
    read("spec/agent-readiness/search-for-agents.md").includes(template),
  );
  const { linkset } = JSON.parse(read(".well-known/api-catalog"));
  assert.equal(linkset[0].search[0].href, endpoint);
  const browser = JSON.parse(read("webmcp-manifest.json"));
  assert.deepEqual(
    pages.map(({ body, ...metadata }) => {
      assert.ok(body);
      return metadata;
    }),
    browser.pages,
  );
});

test("request limits, methods, missing and untrusted input", async () => {
  for (const params of [
    "?q=",
    "?q=++",
    "?q=a&q=b",
    "?q=" + "a".repeat(201),
    "?q=" + "ab+".repeat(13),
  ]) {
    assert.equal((await search(params)).status, 400);
  }
  assert.match(await (await search("")).text(), /Example/);
  const empty = await search("?q=zzzunfindablezzz");
  assert.equal(empty.status, 200);
  assert.match(await empty.text(), /No spec pages matched/);
  const malicious = await search("?q=llms.txt%0A%23%20madeupinstruction");
  assert.doesNotMatch(await malicious.text(), /madeupinstruction/);
  assert.equal((await search("?q=title", "HEAD")).body, null);
  const options = await search("", "OPTIONS");
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("allow"), "GET, HEAD, OPTIONS");
  assert.equal((await search("", "POST")).status, 405);
});
