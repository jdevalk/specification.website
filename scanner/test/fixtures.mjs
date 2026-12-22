import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { brotliCompressSync } from "node:zlib";

/** Serve `routes(origin)`: path → { status, headers, body } or a function of the request. */
export async function serve(routes) {
  let table;
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const { pathname } = new URL(req.url, "http://x");
    const found = table[pathname] ??
      table["*"] ?? {
        status: 404,
        headers: { "content-type": "text/html" },
        body: "<!doctype html><title>Not found</title>",
      };
    const {
      status = 200,
      headers = {},
      body = "",
    } = typeof found === "function" ? found(req) : found;
    const all = { ...table.headers, ...headers };
    if (all.etag && req.headers["if-none-match"] === all.etag)
      return res.writeHead(304, { etag: all.etag }).end();
    let out = Buffer.from(body);
    if (table.compress && out.length > 1400) {
      out = brotliCompressSync(out);
      all["content-encoding"] = "br";
      all.vary = [all.vary, "Accept-Encoding"].filter(Boolean).join(", ");
    }
    res.writeHead(status, all);
    res.end(out);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  table = routes(origin);
  return {
    origin,
    requests,
    close: () =>
      new Promise((r) => {
        server.close(r);
        server.closeAllConnections();
      }),
  };
}

const html = { "content-type": "text/html; charset=utf-8" };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const text =
  "This paragraph exists so that the page has enough real text to be judged by the scanner. ".repeat(
    6,
  );

export function goodSite(origin) {
  const page = (path, title) => (req) => {
    if (req.headers.accept === "text/markdown")
      return {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          vary: "Accept",
        },
        body: `# ${title}\n`,
      };
    const etag = `"${createHash("md5").update(path).digest("hex")}"`;
    return {
      headers: {
        ...html,
        etag,
        vary: "Accept",
        "cache-control": "public, max-age=0, must-revalidate",
        "permissions-policy": "camera=()",
        "tdm-reservation": "0",
        link: '</llms.txt>; rel="describedby"; type="text/markdown"',
      },
      body: `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="About ${title}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#ffffff">
<link rel="canonical" href="${origin}${path}">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/touch.png">
<meta property="og:title" content="${title}"><meta property="og:description" content="d">
<meta property="og:image" content="${origin}/touch.png"><meta property="og:url" content="${origin}${path}">
<meta property="og:type" content="website">
<link rel="stylesheet" href="/site.css">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"x"}</script>
</head><body>
<a class="skip" href="#main">Skip to content</a>
<header><nav><a href="/">Home</a> <a href="/docs/">Docs</a> <a href="/about/">About</a></nav></header>
<main id="main"><h1>${title}</h1><h2>Section</h2><p>${text}</p><img src="/touch.png" alt="A dot" width="1" height="1"></main>
<footer><a href="/privacy/">Privacy policy</a></footer></body></html>`,
    };
  };
  const skill = "---\nname: x\ndescription: y\n---\n";
  return {
    compress: true,
    headers: {
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
      "cache-control": "public, max-age=3600",
    },
    "/": page("/", "Good site"),
    "/docs/": page("/docs/", "Docs"),
    "/about/": page("/about/", "About"),
    "/privacy/": page("/privacy/", "Privacy"),
    "/site.css": {
      headers: { "content-type": "text/css", etag: '"c"' },
      body: `body{font-size:1rem;color:light-dark(#111,#eee);background:light-dark(#fff,#111)}a{color:light-dark(#003399,#9ecbff);display:inline-block;padding:8px}
.skip{position:absolute;left:-999px}.skip:focus{left:0}:focus-visible{outline:3px solid light-dark(#003399,#9ecbff)}`,
    },
    "/icon.svg": {
      headers: { "content-type": "image/svg+xml" },
      body: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1' fill='#0a7d33'/></svg>",
    },
    "/touch.png": { headers: { "content-type": "image/png" }, body: PNG },
    "/favicon.ico": { headers: { "content-type": "image/x-icon" }, body: PNG },
    "/robots.txt": {
      headers: { "content-type": "text/plain" },
      body: `User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nContent-Signal: search=yes, ai-train=no\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
    },
    "/sitemap.xml": {
      headers: { "content-type": "application/xml" },
      body: `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url>${["docs", "about", "privacy"].map((x) => `<url><loc>${origin}/${x}/</loc></url>`).join("")}</urlset>`,
    },
    "/llms.txt": {
      headers: { "content-type": "text/markdown" },
      body: `# Good site\n\n> A fixture.\n\n## Docs\n\n- [Docs](${origin}/docs/): All of it\n`,
    },
    "/.well-known/security.txt": {
      headers: { "content-type": "text/plain" },
      body: `Contact: mailto:security@example.com\nExpires: ${new Date(Date.now() + 200 * 864e5).toISOString()}\n`,
    },
    "/.well-known/agent-skills/index.json": {
      headers: {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      },
      body: JSON.stringify({
        $schema: "x",
        skills: [
          {
            name: "x",
            type: "skill-md",
            description: "y",
            url: "x/SKILL.md",
            digest: `sha256:${createHash("sha256").update(skill).digest("hex")}`,
          },
        ],
      }),
    },
    "/.well-known/agent-skills/x/SKILL.md": {
      headers: { "content-type": "text/markdown" },
      body: skill,
    },
    "*": {
      status: 404,
      headers: html,
      body: `<!doctype html><html lang="en"><title>Not found</title><main><h1>Not found</h1><p>That page does not exist, or it has moved.</p><a href="/">Home</a></main></html>`,
    },
  };
}

export const HOSTILE = `</script><img src=x onerror=alert(1)>\u001b[31m[x](javascript:alert(1))\u202e`;

/** Answers 200 to everything, like a misconfigured single-page app. */
export function badSite(origin) {
  const body = `<html><head><title></title>
<meta name="viewport" content="width=device-width, user-scalable=no">
<script src="/app.js"></script>
<script type="application/ld+json">{"@type": broken}</script></head><body>
<h1>One</h1><h4>${HOSTILE.replace("</script>", "")}</h4>
<a href="/x"></a><a href="/y">click here</a><div onclick="x()">Go</div>
<img src="/missing.png"><input type="text" name="email"><p style="color:#bbb;background:#fff">Pale text on white</p>
<p>${text}</p></body></html>`;
  return {
    headers: {
      "content-type": "text/html",
      "x-xss-protection": "1; mode=block",
      "set-cookie": ["session_id=1", "_ga=GA1.2.3; Path=/"],
      "content-security-policy": "script-src * 'unsafe-inline'",
    },
    "/": { body },
    "/app.js": {
      headers: { "content-type": "text/javascript" },
      body: `addEventListener("unload", () => {});`,
    },
    "/robots.txt": {
      headers: { "content-type": "text/plain" },
      body: "User-agent: *\nDisallow: /\nContent-Signals: ai-train=maybe\n",
    },
    "/.well-known/security.txt": {
      headers: { "content-type": "text/plain" },
      body: "Contact: me@example.com\nExpires: 2020-01-01T00:00:00Z\n",
    },
    "/.well-known/agent-card.json": {
      headers: { "content-type": "application/json" },
      body: `{"name":"x"}`,
    },
    "/.well-known/gpc.json": { status: 503, body: "later" },
    "/missing.png": { status: 404, body: "" },
    "*": { body },
    origin,
  };
}

/** DNS answers from a table of "TYPE name" → records; missing means "no record". */
export const fakeDns = (table, { secure = true, dead = false } = {}) => {
  const query = async (name, type) =>
    dead ? null : { secure, records: table[`${type} ${name}`] ?? [] };
  return {
    query,
    zone: async () => (dead ? null : "example.com"),
    caa: async () =>
      dead ? null : { name: "example.com", records: table.caa ?? [] },
  };
};
