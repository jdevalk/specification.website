// A deliberately low-level HTTP client. fetch() hides the things a scanner has to
// see: it follows redirects, decodes bodies and drops 1xx responses. This keeps
// the raw encoding, every redirect hop and any 103 Early Hints.
import { lookup as dnsLookup } from "node:dns";
import { BlockList, isIP } from "node:net";
import zlib from "node:zlib";
import { Agent, EnvHttpProxyAgent, request } from "undici";

export const USER_AGENT =
  "Mozilla/5.0 (compatible; SpecificationWebsiteScanner/0.1; +https://specification.website/)";

const MAX_BODY = 5 * 1024 * 1024;

const privateNets = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
])
  privateNets.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
])
  privateNets.addSubnet(net, bits, "ipv6");

export function isPrivateAddress(ip) {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  const address = mapped ?? ip;
  return privateNets.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

export function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, "");
  if (isIP(h)) return isPrivateAddress(h);
  return /(^|\.)(localhost|local|internal)$/i.test(h);
}

function guardedLookup(hostname, options, cb) {
  dnsLookup(hostname, options, (err, address, family) => {
    if (err) return cb(err);
    const all = Array.isArray(address) ? address : [{ address, family }];
    if (all.some((a) => isPrivateAddress(a.address)))
      return cb(new Error(`${hostname} resolves to a private address`));
    cb(null, address, family);
  });
}

function decode(buffer, encoding) {
  const limit = { maxOutputLength: MAX_BODY * 4 };
  let out = buffer;
  for (const enc of encoding
    .split(",")
    .map((e) => e.trim())
    .reverse()) {
    if (enc === "br") out = zlib.brotliDecompressSync(out, limit);
    else if (enc === "gzip" || enc === "x-gzip")
      out = zlib.gunzipSync(out, limit);
    else if (enc === "deflate") out = zlib.inflateSync(out, limit);
    else if (enc === "zstd") out = zlib.zstdDecompressSync(out, limit);
  }
  return out;
}

export function createClient({
  timeout = 15000,
  concurrency = 6,
  maxRequests = 250,
  allowPrivate = false,
} = {}) {
  const connect = {
    timeout,
    ...(allowPrivate ? {} : { lookup: guardedLookup }),
  };
  const options = {
    connect,
    headersTimeout: timeout,
    bodyTimeout: timeout,
    allowH2: true,
  };
  const direct = new Agent(options);
  // A page under test controls many of the URLs fetched here (og:image, hreflang,
  // sitemaps), so only a scan that was itself aimed at a private host may reach one.
  const proxied =
    process.env.HTTPS_PROXY || process.env.https_proxy
      ? new EnvHttpProxyAgent(options)
      : direct;

  const cache = new Map();
  const waiting = [];
  let active = 0;
  let count = 0;

  async function slot(fn) {
    if (active >= concurrency) await new Promise((r) => waiting.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  }

  async function once(url, { method = "GET", headers = {}, body } = {}) {
    const base = {
      url,
      status: 0,
      headers: {},
      setCookie: [],
      body: Buffer.alloc(0),
      text: "",
      wireBytes: 0,
      informational: [],
      error: null,
    };
    let target;
    try {
      target = new URL(url);
    } catch {
      return { ...base, error: "invalid URL" };
    }
    if (!/^https?:$/.test(target.protocol))
      return { ...base, error: `unsupported scheme ${target.protocol}` };
    const isPrivate = isPrivateHost(target.hostname);
    if (isPrivate && !allowPrivate)
      return { ...base, error: "refused: private address" };
    if (++count > maxRequests)
      return { ...base, error: `request budget of ${maxRequests} used up` };

    const started = performance.now();
    try {
      const res = await request(target, {
        method,
        body,
        dispatcher: isPrivate ? direct : proxied,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "accept-encoding": "br, gzip",
          ...headers,
        },
        signal: AbortSignal.timeout(timeout),
        onInfo: (i) =>
          base.informational.push({ status: i.statusCode, headers: i.headers }),
      });
      const chunks = [];
      let size = 0;
      let truncated = false;
      for await (const chunk of res.body) {
        chunks.push(chunk);
        size += chunk.length;
        if (size >= MAX_BODY) {
          truncated = true;
          break;
        }
      }
      const raw = Buffer.concat(chunks);
      const head = {};
      for (const [k, v] of Object.entries(res.headers))
        head[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
      const cookies = res.headers["set-cookie"];
      let out = raw;
      if (head["content-encoding"] && raw.length && !truncated)
        out = decode(raw, head["content-encoding"].toLowerCase());
      // Sitemaps are commonly stored gzipped (.xml.gz) with no Content-Encoding.
      if (out[0] === 0x1f && out[1] === 0x8b && /\.gz$/.test(target.pathname))
        out = zlib.gunzipSync(out, { maxOutputLength: MAX_BODY * 4 });
      return {
        ...base,
        status: res.statusCode,
        headers: head,
        setCookie: cookies ? [cookies].flat() : [],
        raw,
        body: out,
        text: out.toString("utf8"),
        wireBytes: raw.length,
        truncated,
        ms: Math.round(performance.now() - started),
      };
    } catch (e) {
      return { ...base, error: e.cause?.message || e.message || String(e) };
    }
  }

  function get(url, opts = {}) {
    const { fresh, ...rest } = opts;
    const key = JSON.stringify([url, rest]);
    if (fresh) return slot(() => once(url, rest));
    if (!cache.has(key))
      cache.set(
        key,
        slot(() => once(url, rest)),
      );
    return cache.get(key);
  }

  async function follow(url, opts = {}, max = 10) {
    const hops = [];
    let current = url;
    for (let i = 0; i <= max; i++) {
      const res = await get(current, opts);
      const location = res.headers.location;
      if (![301, 302, 303, 307, 308].includes(res.status) || !location)
        return { ...res, hops };
      hops.push(res);
      if (!URL.canParse(location, current))
        return { ...res, hops, error: "invalid redirect target" };
      current = new URL(location, current).href;
      if (hops.some((h) => h.url === current))
        return { ...res, hops, error: "redirect loop" };
    }
    return { ...hops.at(-1), hops, error: "too many redirects" };
  }

  return {
    get,
    follow,
    get requests() {
      return count;
    },
    close: () => Promise.all([direct.close(), proxied.close()]),
  };
}
