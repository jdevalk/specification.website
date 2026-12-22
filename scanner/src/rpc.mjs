// Handshakes with agent endpoints. These are the only POST requests the scanner
// makes. They ask what a server offers and never call a tool or send a message.
const CLIENT = { name: "specification-website-scanner", version: "0.1" };
const LEGACY = "2025-11-25";
const MODERN = "2026-07-28";

async function call(ctx, url, method, params, headers = {}, id = 1) {
  const res = await ctx.http.get(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(id === null ? {} : { id }),
      method,
      params,
    }),
  });
  const documents = /event-stream/.test(res.headers["content-type"] ?? "")
    ? [...res.text.matchAll(/^data: ?(.+)$/gm)].map((m) => m[1])
    : [res.text];
  for (const d of documents)
    try {
      const message = JSON.parse(d);
      if (message?.jsonrpc === "2.0" && (message.result || message.error))
        return { res, message };
    } catch {
      continue;
    }
  return { res, message: null };
}

/** → { tools } | { auth: true } | { error, unreachable? } */
export async function mcpTools(ctx, url) {
  const modern = await call(
    ctx,
    url,
    "tools/list",
    {
      _meta: {
        "io.modelcontextprotocol/protocolVersion": MODERN,
        "io.modelcontextprotocol/clientInfo": CLIENT,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
    { "mcp-protocol-version": MODERN, "mcp-method": "tools/list" },
  );
  if (!modern.res.status) return { error: modern.res.error, unreachable: true };
  if ([401, 403].includes(modern.res.status)) return { auth: true };
  if (Array.isArray(modern.message?.result?.tools))
    return { tools: modern.message.result.tools, version: MODERN };

  const hello = await call(ctx, url, "initialize", {
    protocolVersion: LEGACY,
    capabilities: {},
    clientInfo: CLIENT,
  });
  if ([401, 403].includes(hello.res.status)) return { auth: true };
  const version = hello.message?.result?.protocolVersion;
  if (!version)
    return {
      error:
        hello.message?.error?.message ??
        `answers ${hello.res.status || hello.res.error} to initialize`,
      unreachable: !hello.res.status || hello.res.status >= 502,
    };
  const session = hello.res.headers["mcp-session-id"];
  const headers = {
    "mcp-protocol-version": version,
    ...(session ? { "mcp-session-id": session } : {}),
  };
  await call(ctx, url, "notifications/initialized", {}, headers, null);
  const list = await call(ctx, url, "tools/list", {}, headers, 2);
  if (Array.isArray(list.message?.result?.tools))
    return { tools: list.message.result.tools, version };
  // A server may offer only prompts or resources.
  return hello.message.result.capabilities?.tools
    ? { error: "announces tools, but tools/list returns none" }
    : { tools: [], version };
}

/** Asks an A2A endpoint for a task that cannot exist: no agent does any work. */
export async function a2aAnswers(ctx, url) {
  const { res, message } = await call(
    ctx,
    url,
    "GetTask",
    { id: "00000000-0000-4000-8000-000000000000" },
    { "a2a-version": "1.0" },
  );
  if (!res.status || [502, 503, 504, 429].includes(res.status))
    return { unsure: res.status ? `answers ${res.status}` : res.error };
  if ([401, 403].includes(res.status)) return { auth: true };
  return message ? {} : { error: `answers ${res.status} without JSON-RPC` };
}
