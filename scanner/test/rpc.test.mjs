// Agent endpoints, played by a local server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../src/http.mjs";
import { a2aAnswers, mcpTools } from "../src/rpc.mjs";
import { createServer } from "node:http";

async function withServer(answer, fn) {
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const message = JSON.parse(body);
    calls.push(message.method);
    const { status = 200, type = "application/json", data } = answer(message);
    res.writeHead(status, { "content-type": type });
    const text = data
      ? JSON.stringify({ jsonrpc: "2.0", id: message.id, ...data })
      : "";
    res.end(
      /event-stream/.test(type) ? `event: message\ndata: ${text}\n\n` : text,
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const http = createClient({ timeout: 3000, allowPrivate: true });
  try {
    return await fn(
      { http },
      `http://127.0.0.1:${server.address().port}/`,
      calls,
    );
  } finally {
    await http.close();
    server.close();
    server.closeAllConnections();
  }
}
const tools = [{ name: "search", description: "d", inputSchema: {} }];

test("MCP: a current server answers tools/list at once", () =>
  withServer(
    (m) =>
      m.method === "tools/list"
        ? { data: { result: { tools } } }
        : { status: 400 },
    async (ctx, url, calls) => {
      assert.deepEqual((await mcpTools(ctx, url)).tools, tools);
      assert.deepEqual(calls, ["tools/list"]);
    },
  ));

test("MCP: an older server gets a handshake first, over an event stream", () => {
  let ready = false;
  return withServer(
    (m) => {
      const type = "text/event-stream";
      if (m.method === "initialize")
        return {
          type,
          data: {
            result: {
              protocolVersion: "2025-06-18",
              capabilities: { tools: {} },
            },
          },
        };
      if (m.method === "notifications/initialized") {
        ready = true;
        return { status: 202 };
      }
      return ready
        ? { type, data: { result: { tools } } }
        : { status: 400, data: { error: { code: -32000, message: "no" } } };
    },
    async (ctx, url, calls) => {
      const r = await mcpTools(ctx, url);
      assert.equal(r.version, "2025-06-18");
      assert.deepEqual(r.tools, tools);
      assert.ok(!calls.includes("tools/call"));
    },
  );
});

test("MCP: a locked door and a page that is no server are told apart", async () => {
  await withServer(
    () => ({ status: 401 }),
    async (ctx, url) =>
      assert.deepEqual(await mcpTools(ctx, url), { auth: true }),
  );
  await withServer(
    () => ({ status: 404 }),
    async (ctx, url) => assert.match((await mcpTools(ctx, url)).error, /404/),
  );
});

test("A2A: an unknown task is the right answer, silence is not", async () => {
  await withServer(
    () => ({ data: { error: { code: -32001, message: "Task not found" } } }),
    async (ctx, url) => assert.deepEqual(await a2aAnswers(ctx, url), {}),
  );
  await withServer(
    () => ({ status: 404 }),
    async (ctx, url) => assert.match((await a2aAnswers(ctx, url)).error, /404/),
  );
});
