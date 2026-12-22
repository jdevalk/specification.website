import { createHash } from "node:crypto";
import { parseCookie, parseCsp } from "../parse.mjs";
import {
  NO_BROWSER,
  count,
  fail,
  fromVisits,
  leaving,
  noSignIn,
  manual,
  na,
  pass,
  perPage,
  probe,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const csp = (p) => [
  ...parseCsp(p.headers["content-security-policy"]),
  ...p
    .$('meta[http-equiv="Content-Security-Policy" i]')
    .toArray()
    .flatMap((el) => parseCsp(el.attribs.content)),
];

const SESSION = /sess|sid$|auth|token|login|jwt|remember/i;
// CSRF tokens are read by scripts on purpose.
const NOT_SESSION = /csrf|xsrf/i;

/** Present on every scanned page, or a list of the pages without it. */
const header = (title, judge) => (ctx, t) => {
  const name = title.toLowerCase();
  const absent = perPage(ctx, (p) => (p.headers[name] ? null : `no ${title}`));
  if (absent.length === ctx.pages.length)
    return t.missing(`No ${title} header`);
  if (absent.length) return fail(absent[0], absent.slice(1));
  return judge(ctx.home.headers[name], ctx);
};

const tlsReady = (ctx) =>
  !ctx.isHttps
    ? na("The site was scanned over plain HTTP")
    : !ctx.tls || ctx.tls.error
      ? unknown(`TLS could not be inspected: ${ctx.tls?.error ?? "no result"}`)
      : null;

const nonces = (html) =>
  [...html.matchAll(/\snonce=["']([^"']+)["']/g)].map((m) => m[1]);

export default {
  "https-tls": {
    auto: "full",
    note: "This looks at one host; do the same for every other host you control.",
    run(ctx) {
      if (!ctx.isHttps)
        return ctx.isLocal
          ? na("A local site, scanned over HTTP")
          : fail("The site is served over plain HTTP");
      const errors = [];
      const concerns = [];
      const location = ctx.plain?.headers.location;
      if (ctx.plain?.status) {
        if (!location || ctx.plain.status < 300 || ctx.plain.status > 399)
          errors.push(
            `http://${ctx.host}/ answers ${ctx.plain.status} instead of redirecting to HTTPS`,
          );
        else if (!/^https:/i.test(new URL(location, ctx.plain.url).protocol))
          errors.push(
            `http://${ctx.host}/ redirects to ${location}, not to HTTPS`,
          );
        else if (![301, 308].includes(ctx.plain.status))
          concerns.push(
            `HTTP redirects to HTTPS with a temporary ${ctx.plain.status}`,
          );
      }
      const t = ctx.tls;
      if (!t || t.error)
        return errors.length
          ? verdict({ errors })
          : unknown(
              `HTTP ${ctx.plain?.status ? "redirects to HTTPS" : "could not be reached"}, but TLS could not be inspected: ${t?.error}`,
            );
      if (!t.authorized)
        errors.push(`The certificate is not trusted: ${t.authorizationError}`);
      if (t.legacy) errors.push(`Obsolete ${t.legacy} is still accepted`);
      const days = t.certificate
        ? (Date.parse(t.certificate.validTo) - Date.now()) / 864e5
        : Infinity;
      if (days > 0 && days < 7)
        concerns.push(`The certificate expires in ${Math.floor(days)} days`);
      if (t.protocol !== "TLSv1.3")
        concerns.push(`TLS 1.3 was not negotiated (${t.protocol})`);
      return verdict({
        errors,
        concerns,
        ok: `${t.protocol}, trusted certificate, HTTP redirects`,
      });
    },
  },
  "tls-configuration": {
    auto: "partial",
    left: "Compression, 0-RTT and cipher order need SSL Labs or internet.nl.",
    run(ctx) {
      if (ctx.tls?.insecureRenegotiation)
        return fail(
          "The server lacks secure renegotiation (RFC 5746), so TLS 1.2 clients refuse it",
        );
      const blocked = tlsReady(ctx);
      if (blocked) return blocked;
      const c = ctx.tls.certificate;
      const errors = [];
      const concerns = [];
      if (c?.keyType === "rsa" && c.keyBits < 2048)
        errors.push(`The RSA key is only ${c.keyBits} bits`);
      const suite =
        ctx.tls.tls12?.cipher?.standardName ?? ctx.tls.tls12?.cipher?.name;
      if (suite && !/GCM|CHACHA20|CCM/i.test(suite))
        concerns.push(`TLS 1.2 negotiates ${suite}, which is not AEAD`);
      if (suite && !/ECDHE|DHE/i.test(suite))
        errors.push(`TLS 1.2 negotiates ${suite}, without forward secrecy`);
      for (const w of ctx.tls.weak ?? [])
        concerns.push(`TLS 1.2 still accepts a weak suite: ${w}`);
      return verdict({
        errors,
        concerns,
        ok: `Strong key${suite ? `; TLS 1.2 uses ${suite}, and no weak suite was accepted` : ""}`,
      });
    },
  },
  hsts: {
    auto: "full",
    note: "With includeSubDomains, every subdomain has to work over HTTPS.",
    run(ctx, t) {
      if (!ctx.isHttps) return na("HSTS only applies to HTTPS");
      return header("Strict-Transport-Security", (value) => {
        const age = Number(value.match(/max-age\s*=\s*"?(\d+)/i)?.[1]);
        if (Number.isNaN(age)) return fail(`No valid max-age: ${value}`);
        if (age === 0) return fail("max-age=0 switches HSTS off");
        return verdict({
          concerns: [
            age < 15552000 &&
              `max-age is ${Math.round(age / 86400)} days; aim for a year or more`,
            !/includeSubDomains/i.test(value) && "includeSubDomains is not set",
          ].filter(Boolean),
          ok: value,
        });
      })(ctx, t);
    },
  },
  "content-security-policy": {
    auto: "full",
    async run(ctx, t) {
      const without = ctx.pages.filter((p) => !csp(p).length);
      if (without.length === ctx.pages.length)
        return ctx.home.headers["content-security-policy-report-only"]
          ? warn("The policy is report-only, so nothing is enforced")
          : t.missing("No Content-Security-Policy");
      if (without.length)
        return fail(
          `${without[0].url} has no policy`,
          without.slice(1).map((p) => p.url),
        );
      const policies = csp(ctx.home);
      const errors = [];
      const concerns = [];
      // Several policies combine: a source must satisfy all of them, so a
      // weakness only counts if no policy closes it.
      const every = (fn) => policies.every(fn);
      const script = (d) => d["script-src"] ?? d["default-src"];
      if (every((d) => !script(d)))
        errors.push(
          "Scripts are not restricted (no script-src or default-src)",
        );
      const strong = (s) =>
        s.some((x) => /^'(nonce-|sha(256|384|512)-|strict-dynamic)/i.test(x));
      const restricting = policies.map(script).filter(Boolean);
      const all = (fn) => restricting.length && restricting.every(fn);
      if (all((s) => s.includes("'unsafe-inline'") && !strong(s)))
        errors.push("script-src allows 'unsafe-inline' with no nonce or hash");
      if (all((s) => s.includes("'unsafe-eval'")))
        concerns.push("script-src allows 'unsafe-eval'");
      if (
        all(
          (s) =>
            !s.includes("'strict-dynamic'") &&
            s.some((x) => /^(\*|https?:|data:)$/.test(x)),
        )
      )
        errors.push("script-src allows scripts from any host");
      if (every((d) => !d["base-uri"])) concerns.push("No base-uri");
      if (every((d) => !(d["object-src"] ?? d["default-src"])))
        concerns.push("No object-src");
      const nonce = nonces(ctx.home.html);
      if (nonce.length) {
        // Two requests back to back, or an expiring cache could hide the problem.
        const first = await ctx.http.get(ctx.home.url, { fresh: true });
        const second = await ctx.http.get(ctx.home.url, { fresh: true });
        const reused = nonces(first.text)[0];
        if (reused && nonces(second.text).includes(reused))
          errors.push(
            "The nonce is the same on two responses, so it protects nothing",
          );
      }
      const refused = new Set(
        fromVisits(ctx, (v) =>
          v.violations
            .filter((x) => x.enforced)
            .map((x) => `the policy blocks ${x.blocked} (${x.directive})`),
        ),
      );
      return leaving(
        verdict({
          errors,
          concerns: [...concerns, ...refused],
          ok: "An enforced policy that restricts scripts and blocks nothing the pages load",
        }),
        !ctx.browser?.visits && NO_BROWSER,
      );
    },
  },
  "trusted-types": {
    auto: "full",
    run: (ctx, t) =>
      csp(ctx.home).some((d) =>
        d["require-trusted-types-for"]?.includes("'script'"),
      )
        ? pass("Trusted Types are enforced")
        : /require-trusted-types-for/.test(
              ctx.home.headers["content-security-policy-report-only"] ?? "",
            )
          ? warn("Trusted Types are report-only")
          : ctx.pages.some((p) => p.$("script").length)
            ? t.missing("No require-trusted-types-for directive")
            : na("No scripts on the scanned pages"),
  },
  "frame-ancestors": {
    auto: "full",
    run(ctx) {
      const errors = [];
      const concerns = [];
      for (const p of ctx.pages) {
        // frame-ancestors is ignored in a <meta> policy, so only the header counts.
        const sources = parseCsp(p.headers["content-security-policy"])
          .map((d) => d["frame-ancestors"])
          .filter(Boolean);
        const xfo = p.headers["x-frame-options"];
        if (sources.length) {
          if (sources.every((s) => s.some((x) => /^(\*|https?:)$/.test(x))))
            errors.push(`${p.url}: frame-ancestors allows any site`);
        } else if (!xfo) errors.push(`${p.url}: any site can frame this page`);
        else if (!/^\s*(deny|sameorigin)\s*$/i.test(xfo))
          errors.push(
            `${p.url}: X-Frame-Options "${xfo}" is not honoured by browsers`,
          );
        else concerns.push(`${p.url}: only the legacy X-Frame-Options is set`);
      }
      return verdict({
        errors,
        concerns,
        ok: "frame-ancestors is set on every page",
      });
    },
  },
  "x-content-type-options": {
    auto: "full",
    run(ctx) {
      const bad = [...ctx.pages, ...ctx.stylesheets, ...ctx.scripts]
        .filter((r) => ctx.isFirstParty(r.url) || r.$)
        .filter(
          (r) =>
            !/^\s*nosniff\s*(,|$)/i.test(
              r.headers["x-content-type-options"] ?? "",
            ),
        )
        .map((r) => `${r.url}: no nosniff`);
      return verdict({
        errors: bad,
        ok: "nosniff on every page, stylesheet and script checked",
      });
    },
  },
  "x-xss-protection": {
    auto: "full",
    run(ctx) {
      const v = ctx.pages
        .map((p) => p.headers["x-xss-protection"])
        .find((x) => x !== undefined);
      if (v === undefined) return pass("Not sent");
      return v.trim() === "0"
        ? warn("Sent as 0: harmless, but no browser reads it")
        : fail(`Sent as "${v}"`);
    },
  },
  "referrer-policy": {
    auto: "full",
    run(ctx, t) {
      const errors = [];
      const absent = [];
      for (const p of ctx.pages) {
        // The last recognised token wins, which allows a fallback list.
        const v = (p.meta("referrer") ?? p.headers["referrer-policy"])
          ?.toLowerCase()
          .split(",")
          .map((s) => s.trim())
          .at(-1);
        if (!v) absent.push(`${p.url}: no Referrer-Policy`);
        else if (/^(unsafe-url|no-referrer-when-downgrade)$/.test(v))
          errors.push(`${p.url}: "${v}" sends full URLs to other sites`);
      }
      if (errors.length) return fail(errors[0], errors.slice(1));
      return absent.length
        ? t.missing(absent[0], absent.slice(1))
        : pass("A safe policy on every page");
    },
  },
  "permissions-policy": {
    auto: "full",
    run: header("Permissions-Policy", (value, ctx) => {
      const denied = [...value.matchAll(/([\w-]+)\s*=\s*\(\s*\)/g)].map(
        (m) => m[1],
      );
      const uses = {
        geolocation: /geolocation\s*\.\s*(getCurrentPosition|watchPosition)/,
        camera: /getUserMedia\s*\(\s*\{[^}]*video/,
        microphone: /getUserMedia\s*\(\s*\{[^}]*audio/,
        payment: /new\s+PaymentRequest\s*\(/,
        "publickey-credentials-get":
          /credentials\s*\.\s*get\s*\(\s*\{[^}]*publicKey/,
        "clipboard-write": /clipboard\s*\.\s*write(Text)?\s*\(/,
        fullscreen: /\.requestFullscreen\s*\(/,
      };
      const clash = Object.keys(uses).filter(
        (f) => denied.includes(f) && uses[f].test(ctx.js),
      );
      return verdict({
        errors: clash.map(
          (f) => `${f} is switched off, but the site's scripts use it`,
        ),
        concerns: /=\s*\*/.test(value)
          ? [`A feature is open to every origin: ${value}`]
          : [],
        ok: value,
      });
    }),
  },
  "cross-origin-isolation": {
    auto: "partial",
    left: "Check sign-in and payment pop-ups still work.",
    run(ctx, t) {
      const coop = ctx.home.headers["cross-origin-opener-policy"];
      const corp = ctx.home.headers["cross-origin-resource-policy"];
      if (!coop && !corp) return t.missing("Neither COOP nor CORP is sent");
      const outcome = verdict({
        concerns: [
          !coop && "No Cross-Origin-Opener-Policy",
          coop && /^unsafe-none/i.test(coop) && "COOP is unsafe-none",
          !corp && "No Cross-Origin-Resource-Policy",
        ].filter(Boolean),
        ok: `COOP ${coop}; CORP ${corp}`,
      });
      return noSignIn(ctx) ? leaving(outcome) : outcome;
    },
  },
  "reporting-endpoints": {
    auto: "partial",
    left: "Trigger a violation and confirm the report arrives.",
    run: header("Reporting-Endpoints", (value, ctx) => {
      const names = [...value.matchAll(/([\w-]+)\s*=\s*"([^"]+)"/g)].map(
        (m) => m[1],
      );
      if (!names.length) return fail(`Not a valid structured field: ${value}`);
      const wanted = csp(ctx.home).flatMap((d) => d["report-to"] ?? []);
      const unknownNames = wanted.filter((w) => !names.includes(w));
      return unknownNames.length
        ? fail(`CSP reports to "${unknownNames[0]}", which is not defined`)
        : pass(`Endpoints: ${names.join(", ")}`);
    }),
  },
  "cookie-attributes": {
    auto: "partial",
    left: "Check the cookies set after signing in.",
    run(ctx) {
      const cookies = new Map();
      for (const p of [
        ...ctx.pages,
        ...ctx.redirected.flatMap((r) => r.res.hops),
      ])
        for (const line of p.setCookie ?? []) {
          const c = parseCookie(line);
          cookies.set(c.name, c.attributes);
        }
      for (const c of ctx.browser?.cookies ?? [])
        if (c.firstParty && !cookies.has(c.name))
          cookies.set(c.name, {
            secure: c.secure || undefined,
            httponly: c.httpOnly || undefined,
            // Browsers report the default (Lax) whether or not it was explicit.
            samesite: c.sameSite,
            path: "/",
            viaScript: true,
          });
      if (!cookies.size) return pass("No cookies are set before signing in");
      const errors = [];
      const concerns = [];
      for (const [name, a] of cookies) {
        if (!a.secure && ctx.isHttps) errors.push(`${name}: no Secure`);
        if (!a.samesite) errors.push(`${name}: no SameSite`);
        if (String(a.samesite).toLowerCase() === "none" && !a.secure)
          errors.push(`${name}: SameSite=None without Secure`);
        if (!a.httponly && SESSION.test(name) && !NOT_SESSION.test(name))
          errors.push(
            `${name}: looks like a session cookie, but has no HttpOnly`,
          );
        if (
          name.startsWith("__Host-") &&
          (a.domain || a.path !== "/" || !a.secure)
        )
          errors.push(`${name}: breaks the __Host- rules, so browsers drop it`);
        else if (name.startsWith("__Secure-") && !a.secure)
          errors.push(
            `${name}: breaks the __Secure- rule, so browsers drop it`,
          );
      }
      const outcome = verdict({
        errors,
        concerns,
        ok: `${count(cookies.size, "cookie")}, all with safe attributes`,
      });
      return noSignIn(ctx) ? leaving(outcome) : outcome;
    },
  },
  "mixed-content": {
    auto: "full",
    run(ctx) {
      if (!ctx.isHttps) return na("Mixed content only applies to HTTPS pages");
      const errors = ctx.crawl.pages.flatMap((p) =>
        p.insecure.map((u) => `${p.url}: loads ${u}`),
      );
      const seen = (ctx.browser?.requests ?? [])
        .filter((r) => r.url.startsWith("http://"))
        .map((r) => `${ctx.home.url}: requests ${r.url}`);
      const upgrade = csp(ctx.home).some((d) => d["upgrade-insecure-requests"]);
      return verdict({
        errors: [...errors, ...seen],
        concerns: upgrade
          ? []
          : ["No upgrade-insecure-requests as a safety net"],
        ok: `Everything on ${count(ctx.crawl.pages.length, "page")} loads over HTTPS, with upgrade-insecure-requests set`,
      });
    },
  },
  "subresource-integrity": {
    auto: "full",
    run(ctx) {
      const concerns = perPage(ctx, (p) =>
        p
          .$("script[src],link[rel~=stylesheet][href]")
          .toArray()
          .map((el) => ({
            el,
            url: p.resolve(el.attribs.src ?? el.attribs.href),
          }))
          .filter(
            ({ el, url }) =>
              url && !ctx.isFirstParty(url) && !el.attribs.integrity,
          )
          .map(({ url }) => `no integrity on ${url}`),
      );
      const errors = perPage(ctx, (p) =>
        p
          .$("script[integrity],link[integrity]")
          .toArray()
          .filter((el) => {
            const url = p.resolve(el.attribs.src ?? el.attribs.href);
            return (
              url &&
              new URL(url).origin !== ctx.origin &&
              el.attribs.crossorigin === undefined
            );
          })
          .map(
            (el) =>
              `integrity without crossorigin is blocked: ${el.attribs.src ?? el.attribs.href}`,
          ),
      );
      const external = ctx.pages.some((p) =>
        p
          .$("script[src],link[rel~=stylesheet][href]")
          .toArray()
          .some((el) => {
            const u = p.resolve(el.attribs.src ?? el.attribs.href);
            return u && !ctx.isFirstParty(u);
          }),
      );
      if (!external && !errors.length)
        return na("No third-party scripts or stylesheets");
      return verdict({
        errors,
        concerns,
        ok: "Every third-party script and stylesheet is pinned",
      });
    },
  },
  "security-txt": {
    auto: "full",
    note: "Only a test message shows whether someone reads the contact address.",
    async run(ctx, t) {
      const res = await ctx.follow("/.well-known/security.txt");
      const type = res.headers["content-type"] ?? "";
      if (res.status !== 200 || /text\/html/.test(type)) {
        const old = await ctx.follow("/security.txt");
        return old.status === 200 && /^contact:/im.test(old.text)
          ? fail(
              "Only at /security.txt; it belongs at /.well-known/security.txt",
            )
          : t.missing("No /.well-known/security.txt");
      }
      const field = (name) =>
        [...res.text.matchAll(new RegExp(`^${name}:[ \\t]*(.+)$`, "gim"))].map(
          (m) => m[1].trim(),
        );
      const errors = [];
      const contacts = field("Contact");
      if (!contacts.length) errors.push("No Contact field");
      if (contacts.some((c) => !/^(mailto:|https:|tel:)/i.test(c)))
        errors.push(
          `Contact is not a URI: ${contacts.find((c) => !/^(mailto:|https:|tel:)/i.test(c))}`,
        );
      const expires = field("Expires");
      const at = Date.parse(expires[0]);
      if (expires.length !== 1)
        errors.push(
          `${expires.length} Expires fields; exactly one is required`,
        );
      else if (Number.isNaN(at))
        errors.push(`Expires is not a date: ${expires[0]}`);
      else if (at < Date.now()) errors.push(`Expired on ${expires[0]}`);
      const linked = await probe(
        ctx,
        ["Policy", "Encryption", "Acknowledgments", "Hiring"]
          .flatMap(field)
          .concat(contacts)
          .filter((u) => /^https:/i.test(u)),
      );
      errors.push(...linked.errors);
      const canonical = field("Canonical");
      if (!ctx.isLocal && canonical.length && !canonical.includes(res.url))
        errors.push(`Canonical does not list ${res.url}`);
      return verdict({
        errors,
        unsure: linked.unsure,
        concerns: [
          !/^text\/plain/i.test(type) && `Served as "${type}", not text/plain`,
          at > Date.now() &&
            at - Date.now() < 30 * 864e5 &&
            `Expires soon: ${expires[0]}`,
        ].filter(Boolean),
        ok: `Valid until ${expires[0]}`,
      });
    },
  },
  "caa-records": {
    auto: "full",
    needs: "dns",
    async run(ctx, t) {
      const caa = await ctx.dns.caa(ctx.host);
      if (!caa) return unknown("DNS lookup failed");
      if (!caa.records.length)
        return t.missing(`No CAA record for ${ctx.host}`);
      return caa.records.some((r) => /\bissue(wild)?\b/i.test(r))
        ? pass(`Set at ${caa.name}`, caa.records)
        : warn(
            "CAA exists, but no issue property restricts who can issue",
            caa.records,
          );
    },
  },
  dnssec: {
    auto: "full",
    needs: "dns",
    async run(ctx, t) {
      const res = await ctx.dns.query(ctx.host, "A");
      if (!res)
        return unknown(
          "DNS lookup failed, which can also mean broken signatures",
        );
      return res.secure
        ? pass("Answers validate")
        : t.missing("Answers are not signed");
    },
  },
  dane: {
    auto: "full",
    needs: "dns",
    async run(ctx) {
      const res = await ctx.dns.query(`_443._tcp.${ctx.host}`, "TLSA");
      if (!res) return unknown("DNS lookup failed");
      if (!res.records.length) return na("No TLSA record");
      if (!res.secure)
        return fail(
          "The TLSA record is not DNSSEC-signed, so it must be ignored",
        );
      const c = ctx.tls?.certificate;
      if (!c)
        return unknown(
          "A signed TLSA record exists, but the certificate could not be read",
        );
      const parsed = res.records.map((r) => {
        const [usage, selector, matching, ...hash] = r.split(/\s+/);
        return { usage, selector, matching, hash: hash.join("").toLowerCase() };
      });
      const leaf = parsed.filter((r) => r.usage === "1" || r.usage === "3");
      if (!leaf.length)
        return manual(
          "The record pins a CA; compare it with the chain by hand",
        );
      const ok = leaf.some((r) => {
        const data = r.selector === "0" ? c.raw : c.spki;
        const value =
          r.matching === "0"
            ? data.toString("hex")
            : createHash(r.matching === "1" ? "sha256" : "sha512")
                .update(data)
                .digest("hex");
        return value === r.hash;
      });
      return ok
        ? pass("The signed TLSA record matches the certificate")
        : fail("No TLSA record matches the certificate being served");
    },
  },
  rpki: {
    auto: "full",
    needs: "dns",
    async run(ctx, t) {
      const records = async (name, type) =>
        (await ctx.dns.query(name.replace(/\.$/, ""), type))?.records ?? [];
      const zone = await ctx.dns.zone?.(ctx.host);
      const servers = zone
        ? [
            ...(await records(zone, "NS")).slice(0, 4),
            ...(await records(zone, "MX"))
              .map((r) => r.split(/\s+/).at(-1))
              .filter((n) => n !== ".")
              .slice(0, 3),
          ]
        : [];
      const ips = [];
      for (const [name, most] of [[ctx.host, 2], ...servers.map((s) => [s, 1])])
        for (const type of ["A", "AAAA"])
          ips.push(...(await records(name, type)).slice(0, most));
      // Many addresses share one announcement.
      const seen = new Set();
      if (!ips.length) return unknown("No address to look up");
      const stat = async (call, q) => {
        const res = await ctx.http.get(
          `https://stat.ripe.net/data/${call}/data.json?${new URLSearchParams(q)}`,
          {
            headers: { accept: "application/json" },
          },
        );
        try {
          return res.status === 200 ? JSON.parse(res.text).data : null;
        } catch {
          return null;
        }
      };
      const bad = [];
      const uncovered = [];
      let checked = 0;
      for (const ip of new Set(ips)) {
        const net = await stat("network-info", { resource: ip });
        for (const asn of net?.asns ?? []) {
          if (seen.has(`${asn} ${net.prefix}`)) continue;
          seen.add(`${asn} ${net.prefix}`);
          const v = await stat("rpki-validation", {
            resource: `AS${asn}`,
            prefix: net.prefix,
          });
          if (!v?.status) continue;
          checked++;
          if (/^invalid/.test(v.status))
            bad.push(`${net.prefix} from AS${asn}: ${v.status}`);
          else if (v.status !== "valid")
            uncovered.push(`${net.prefix} from AS${asn} has no ROA`);
        }
      }
      if (!checked) return unknown("RIPEstat gave no answer");
      if (bad.length) return fail(bad[0], bad.slice(1));
      return uncovered.length
        ? t.missing(uncovered[0], uncovered.slice(1))
        : pass(
            `Valid ROA for ${count(checked, "announcement")}${servers.length ? ", name and mail servers included" : ""}`,
          );
    },
  },
  "digest-fields": {
    auto: "full",
    async run(ctx) {
      const errors = [];
      let found = 0;
      for (const r of [...ctx.stylesheets, ...ctx.scripts])
        for (const [name, body] of [
          ["content-digest", r.raw],
          ["unencoded-digest", r.body],
        ]) {
          const m = r.headers[name]?.match(/sha-(256|512)=:([^:]+):/);
          if (!m || r.truncated) continue;
          found++;
          if (createHash(`sha${m[1]}`).update(body).digest("base64") !== m[2])
            errors.push(`${r.url}: ${name} does not match the body`);
        }
      if (!found) return na("No digest headers on the assets checked");
      return verdict({
        errors,
        ok: `${count(found, "digest")} recomputed and matching`,
      });
    },
  },
  "clear-site-data": {
    auto: "partial",
    left: "Sign out and check that the header is on that response.",
    run: (ctx) =>
      noSignIn(ctx) && !ctx.pages.some((p) => p.headers["clear-site-data"])
        ? na(noSignIn(ctx))
        : ctx.pages.some((p) => p.headers["clear-site-data"])
          ? fail(
              "Sent on ordinary pages, which wipes visitors' data on every visit",
            )
          : manual(
              "Not on ordinary pages, which is right; check the sign-out response",
            ),
  },
  "fetch-metadata": {
    auto: "manual",
    unless: noSignIn,
    left: "Send cross-site requests to authenticated endpoints and expect a 403. Only the owner knows which endpoints those are.",
  },
  passkeys: {
    auto: "partial",
    left: "Register and sign in with a passkey on two platforms.",
    run(ctx) {
      if (
        /navigator\.credentials\.(get|create)|PublicKeyCredential/.test(ctx.js)
      )
        return manual("WebAuthn code found; test the sign-in");
      return ctx.pages.some((p) => p.$("input[type=password]").length)
        ? warn("A password login was found with no sign of passkeys")
        : na("No login found on the scanned pages");
    },
  },
  "sanitizer-api": {
    auto: "partial",
    left: "Review whether any HTML the scripts write comes from users or other systems.",
    run(ctx) {
      if (/\.setHTML\s*\(/.test(ctx.js)) return pass("setHTML() is in use");
      const sinks = [
        "innerHTML",
        "outerHTML",
        "insertAdjacentHTML",
        "document.write",
      ].filter((s) => new RegExp(`${s}\\s*(\\(|=[^=])`).test(ctx.js));
      return sinks.length
        ? manual(`Scripts write HTML with ${sinks.join(", ")}`)
        : na("No script here writes HTML into the page");
    },
  },
};
