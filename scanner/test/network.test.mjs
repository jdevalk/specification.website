// TLS, DNS and routing checks against injected facts, since a test cannot
// depend on the public internet.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { checks } from "../src/checks/index.mjs";
import { missingFor } from "../src/outcome.mjs";
import { fakeDns } from "./fixtures.mjs";

const day = 864e5;
const spki = Buffer.from("public key");
const base = () => ({
  isHttps: true,
  isLocal: false,
  host: "example.com",
  origin: "https://example.com",
  home: { headers: {} },
  pages: [],
  plain: {
    status: 301,
    url: "http://example.com/",
    headers: { location: "https://example.com/" },
  },
  tls: {
    protocol: "TLSv1.3",
    alpn: "h2",
    authorized: true,
    legacy: null,
    tls12: {
      cipher: { standardName: "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256" },
    },
    certificate: {
      validTo: new Date(Date.now() + 60 * day).toUTCString(),
      keyType: "ec",
      raw: Buffer.from("cert"),
      spki,
    },
  },
  dns: fakeDns({}),
});
const run = (slug, change = {}, status = "recommended") =>
  checks[slug].run({ ...base(), ...change }, { missing: missingFor(status) });
const result = async (...args) => (await run(...args)).result;
const tls = (change) => ({ tls: { ...base().tls, ...change } });

test("https-tls", async () => {
  assert.equal(await result("https-tls"), "pass");
  assert.equal(
    await result("https-tls", {
      plain: { status: 200, headers: {}, url: "http://example.com/" },
    }),
    "fail",
  );
  assert.equal(
    await result(
      "https-tls",
      tls({ authorized: false, authorizationError: "expired" }),
    ),
    "fail",
  );
  assert.equal(await result("https-tls", tls({ legacy: "TLSv1.1" })), "fail");
  assert.equal(await result("https-tls", tls({ protocol: "TLSv1.2" })), "warn");
  assert.equal(
    await result("https-tls", { tls: { error: "proxy" } }),
    "unknown",
  );
  assert.equal(await result("https-tls", { isHttps: false }), "fail");
});

test("tls-configuration", async () => {
  assert.equal(await result("tls-configuration"), "pass");
  assert.equal(
    await result(
      "tls-configuration",
      tls({ tls12: { cipher: { name: "AES128-SHA" } } }),
    ),
    "fail",
  );
  assert.equal(
    await result(
      "tls-configuration",
      tls({ certificate: { keyType: "rsa", keyBits: 1024 } }),
    ),
    "fail",
  );
});

test("hsts", async () => {
  const page = (v) => {
    const p = {
      url: "https://example.com/",
      headers: v ? { "strict-transport-security": v } : {},
    };
    return { home: p, pages: [p] };
  };
  assert.equal(
    await result("hsts", page("max-age=63072000; includeSubDomains")),
    "pass",
  );
  assert.equal(
    await result("hsts", page("max-age=300; includeSubDomains")),
    "warn",
  );
  assert.equal(await result("hsts", page("max-age=0")), "fail");
  assert.equal(await result("hsts", page()), "warn");
});

test("http3", async () => {
  assert.equal(
    await result("http3", {
      home: { headers: { "alt-svc": 'h3=":443"; ma=86400' } },
    }),
    "pass",
  );
  assert.equal(
    await result("http3", {
      dns: fakeDns({ "HTTPS example.com": ['1 . alpn="h3,h2"'] }),
    }),
    "pass",
  );
  assert.equal(await result("http3"), "warn");
  assert.equal(await result("http3", tls({ alpn: "http/1.1" })), "fail");
});

test("dane", async () => {
  const hash = createHash("sha256").update(spki).digest("hex");
  const dns = (record, o) => ({
    dns: fakeDns({ "TLSA _443._tcp.example.com": [record] }, o),
  });
  assert.equal(await result("dane", {}, "optional"), "na");
  assert.equal(await result("dane", dns(`3 1 1 ${hash}`)), "pass");
  assert.equal(await result("dane", dns(`3 1 1 ${"0".repeat(64)}`)), "fail");
  assert.equal(
    await result("dane", dns(`3 1 1 ${hash}`, { secure: false })),
    "fail",
  );
});

test("dnssec and caa", async () => {
  assert.equal(await result("dnssec"), "pass");
  assert.equal(
    await result("dnssec", { dns: fakeDns({}, { secure: false }) }),
    "warn",
  );
  assert.equal(
    await result("dnssec", { dns: fakeDns({}, { dead: true }) }),
    "unknown",
  );
  assert.equal(
    await result("caa-records", {
      dns: fakeDns({ caa: ['0 iodef "mailto:a@b"'] }),
    }),
    "warn",
  );
});

test("rpki", async () => {
  const dns = fakeDns({ "A example.com": ["192.0.2.1"] });
  const http = (status) => ({
    get: async (url) => ({
      status: 200,
      text: JSON.stringify({
        data: url.includes("network-info")
          ? { asns: ["64500"], prefix: "192.0.2.0/24" }
          : { status },
      }),
    }),
  });
  assert.equal(await result("rpki", { dns, http: http("valid") }), "pass");
  assert.equal(await result("rpki", { dns, http: http("unknown") }), "warn");
  assert.equal(
    await result("rpki", { dns, http: http("invalid_asn") }),
    "fail",
  );
  assert.equal(
    await result("rpki", { dns, http: { get: async () => ({ status: 500 }) } }),
    "unknown",
  );
});
