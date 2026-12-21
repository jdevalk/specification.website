import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseSample, normaliseTarget } from "../src/collect.mjs";
import { decodeCaa } from "../src/dns.mjs";
import { isPrivateAddress, isPrivateHost } from "../src/http.mjs";
import {
  languageTagProblem,
  parseCacheControl,
  parseCookie,
  parseCsp,
  parseLinkHeader,
  parseRobots,
  robotsAllows,
} from "../src/parse.mjs";
import { cookielessIn, trackersIn } from "../src/trackers.mjs";

test("Link header: commas in URLs and quoted titles", () => {
  const links = parseLinkHeader(
    '</a,b>; rel="alternate describedby"; title="x, y; z", <https://e.com/>; rel=next',
  );
  assert.deepEqual(
    links.map((l) => [l.href, l.rel]),
    [
      ["/a,b", ["alternate", "describedby"]],
      ["https://e.com/", ["next"]],
    ],
  );
  assert.equal(links[0].params.title, "x, y; z");
});

test("CSP: several policies, first duplicate directive wins", () => {
  assert.deepEqual(
    parseCsp("default-src 'self'; default-src *, script-src 'none'"),
    [{ "default-src": ["'self'"] }, { "script-src": ["'none'"] }],
  );
});

test("cookies and Cache-Control", () => {
  const c = parseCookie("a=b=c; Path=/; Secure; SameSite=Lax");
  assert.equal(c.name, "a");
  assert.deepEqual(c.attributes, { path: "/", secure: true, samesite: "Lax" });
  assert.deepEqual(parseCacheControl('Public, max-age="60"'), {
    public: true,
    "max-age": "60",
  });
});

test("robots.txt: grouped agents, wildcards, longest match", () => {
  const r = parseRobots(
    "Sitemap: https://e.com/s.xml\nUser-agent: A\nUser-agent: B\nDisallow: /x\nAllow: /x/y\n\nUser-agent: *\nDisallow: /*.pdf$\nContent-Signal: ai-train=no",
  );
  assert.deepEqual(r.groups[0].agents, ["a", "b"]);
  assert.equal(robotsAllows(r, "B", "/x/1"), false);
  assert.equal(robotsAllows(r, "b", "/x/y"), true);
  assert.equal(robotsAllows(r, "other", "/f.pdf"), false);
  assert.equal(robotsAllows(r, "other", "/f.pdf?x"), true);
  assert.equal(r.groups[1].signals[0].value, "ai-train=no");
});

test("language tags", () => {
  for (const ok of ["en", "en-GB", "zh-Hant-TW"])
    assert.equal(languageTagProblem(ok), null, ok);
  for (const bad of ["", "en_GB", "english", "xx-nonsense-tag-9"])
    assert.ok(languageTagProblem(bad), bad);
});

test("targets are normalised without dropping www or credentials leaking", () => {
  assert.equal(normaliseTarget("www.example.com"), "https://www.example.com/");
  assert.equal(
    normaliseTarget("localhost:8080/a#b"),
    "http://localhost:8080/a",
  );
  assert.equal(
    normaliseTarget("https://u:p@example.com"),
    "https://example.com/",
  );
  assert.throws(() => normaliseTarget("file:///etc/passwd"));
});

test("private addresses are recognised", () => {
  for (const a of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "::1",
    "fd00::1",
    "::ffff:10.0.0.1",
  ])
    assert.equal(isPrivateAddress(a), true, a);
  for (const a of ["8.8.8.8", "2606:4700::1111"])
    assert.equal(isPrivateAddress(a), false, a);
  assert.equal(isPrivateHost("localhost"), true);
});

test("CAA records in RFC 3597 form", () => {
  assert.equal(
    decodeCaa(
      "\\# 22 00 05 69 73 73 75 65 6c 65 74 73 65 6e 63 72 79 70 74 2e 6f 72 67",
    ),
    '0 issue "letsencrypt.org"',
  );
});

test("the page sample prefers variety", () => {
  const urls = ["/a/1", "/a/2", "/a/3", "/b", "/c/1"].map(
    (p) => `https://e.com${p}`,
  );
  assert.deepEqual(
    chooseSample(urls, 3).map((u) => new URL(u).pathname),
    ["/a/1", "/b", "/c/1"],
  );
});

test("tracker hosts match whole labels only", () => {
  assert.deepEqual(trackersIn(["https://www.google-analytics.com/x"]), [
    "Google Analytics",
  ]);
  assert.deepEqual(trackersIn(["https://notgoogle-analytics.com/x"]), []);
  assert.deepEqual(cookielessIn(["https://plausible.io/js/x.js"]), [
    "Plausible",
  ]);
});
