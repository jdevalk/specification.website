import { trackersIn } from "../trackers.mjs";
import {
  answers,
  count,
  fail,
  isObject,
  json,
  jsonDocument,
  na,
  pass,
  probe,
  requireKeys,
  trouble,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";

const urlErrors = (d, keys) =>
  keys
    .filter(
      (k) =>
        d?.[k] !== undefined &&
        !(typeof d[k] === "string" && URL.canParse(d[k])),
    )
    .map((k) => `"${k}" is not an absolute URL`);

// IANA's Well-Known URIs registry, the names in wide use without a
// registration, and the ones this specification documents.
const REGISTERED = new Set(
  `acme-challenge acp.json agent-card.json agent-skills ai-catalog.json amphtml api-catalog
  apple-app-site-association apple-app-site-association.json apple-developer-merchantid-domain-association
  appspecific ashrae assetlinks.json atproto-did autoconfig brski caldav carddav change-password cmp
  coap com.apple.remotemanagement core csaf csaf-aggregator csvm dat did.json did-configuration.json
  did-configuration discord dnt dnt-policy.txt dots ecips edhoc enterprise-network-security
  enterprise-transport-security est farcaster.json genid gnap-as-rs gpc.json gs1resolver hoba
  host-meta host-meta.json hosting-provider http-opportunistic http-message-signatures-directory
  idp-proxy jmap jwks.json keybase.txt knx looking-glass masque matrix mcp mcp.json
  mercure microsoft-identity-association.json mta-sts.txt mud nfv-oauth-server-configuration
  ni nodeinfo nostr.json oauth-authorization-server oauth-protected-resource ohttp-gateway
  openid-configuration openid-credential-issuer openid-federation openorg openpgpkey
  open-resource-discovery passkey-endpoints pki-validation posh privacy-sandbox-attestations.json
  private-token-issuer-directory probing.txt pubvendors.json pvd rd related-website-set.json reload-config
  repute-template resourcesync sbom scitt-keys search security.txt smart-configuration sshfp ssf-configuration
  sslcom.json statements.txt stun-key stripe tdmrep.json terraform.json thread time timezone tor-relay
  tpcd traffic-advice trust.txt ucp uma2-configuration void walletconnect.txt web-identity webauthn webfinger
  webweaver wot`.split(/\s+/),
);

/** Fetches a key set and says what is wrong with it. */
async function keySet(ctx, d) {
  if (typeof d?.jwks_uri !== "string" || !URL.canParse(d.jwks_uri)) return {};
  const res = await ctx.http.follow(d.jwks_uri);
  const problem = trouble(res);
  if (problem)
    return {
      [problem === "broken" ? "errors" : "unsure"]: [answers(d.jwks_uri, res)],
    };
  try {
    if (JSON.parse(res.text).keys?.length) return {};
  } catch {
    // Reported below, together with an empty set.
  }
  return { errors: [`${d.jwks_uri} holds no keys`] };
}

/** Endpoints a provider names must at least exist; most refuse a bare GET. */
const gone = async (ctx, urls) =>
  (
    await probe(
      ctx,
      urls.filter((u) => typeof u === "string" && URL.canParse(u)),
    )
  ).errors.filter((e) => /answers 4(04|10)$/.test(e));

async function provider(ctx, d, errors) {
  const keys = await keySet(ctx, d);
  const lost = await gone(ctx, [d?.authorization_endpoint]);
  return {
    errors: [...errors, ...lost, ...(keys.errors ?? [])],
    unsure: keys.unsure,
  };
}

const hasLogin = (ctx) =>
  ctx.pages.some((p) => p.$("input[type=password]").length);

export default {
  "api-catalog": {
    auto: "partial",
    left: "Check that every API is listed.",
    run: jsonDocument({
      path: "/.well-known/api-catalog",
      contentType: /application\/linkset\+json/i,
      async validate(d, ctx, doc) {
        if (!Array.isArray(d?.linkset)) return ['no "linkset" array'];
        const hrefs = d.linkset
          .filter(isObject)
          .flatMap((c) => Object.values(c).flat())
          .map((l) => l?.href)
          .filter((h) => typeof h === "string" && URL.canParse(h, doc.res.url))
          .map((h) => new URL(h, doc.res.url).href);
        return [
          ...d.linkset
            .filter((c) => !isObject(c) || !c.anchor)
            .map(() => "a linkset entry has no anchor"),
          ...(await gone(ctx, hrefs)),
        ];
      },
    }),
  },
  "apple-app-site-association": {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/apple-app-site-association",
      absent: "No association file; only needed with an Apple app",
      async validate(d, ctx) {
        if (
          !isObject(d) ||
          !(
            d.applinks ||
            d.webcredentials ||
            d.activitycontinuation ||
            d.appclips
          )
        )
          return [
            "No applinks, webcredentials, activitycontinuation or appclips",
          ];
        const errors = [];
        for (const a of [d.applinks?.details ?? []].flat()) {
          const ids = [a?.appIDs ?? a?.appID ?? []].flat();
          if (!ids.length) errors.push("An applinks entry names no app");
          errors.push(
            ...ids
              .filter((i) => !/^[A-Z0-9]{10}\.[\w.-]+$/i.test(i))
              .map((i) => `${i} is not a team ID and bundle ID`),
          );
        }
        const first = await ctx.get("/.well-known/apple-app-site-association");
        if (first.status >= 300 && first.status < 400)
          errors.push("Answers with a redirect, which Apple does not follow");
        // Devices do not ask the site: they get the copy Apple keeps.
        if (ctx.isLocal) return errors;
        const copy = await ctx.http.get(
          `https://app-site-association.cdn-apple.com/a/v1/${ctx.host}`,
        );
        if (copy.status === 404)
          errors.push("Apple's servers hold no copy for this domain");
        else if (copy.status !== 200)
          return {
            errors,
            left: "Open a link on a device with the app; Apple's copy of the file could not be read.",
          };
        else
          try {
            if (JSON.stringify(JSON.parse(copy.text)) !== JSON.stringify(d))
              return {
                errors,
                concerns: [
                  "Devices still get an older copy from Apple's servers",
                ],
              };
          } catch {
            errors.push("Apple's copy is not valid JSON");
          }
        return { errors, ok: "Valid, and Apple's servers hold the same copy" };
      },
    }),
  },
  "assetlinks-json": {
    auto: "full",
    note: "Only a device shows whether the fingerprint belongs to the published app.",
    run: jsonDocument({
      path: "/.well-known/assetlinks.json",
      absent: "No assetlinks.json; only needed with an Android app",
      async validate(d, ctx) {
        if (!Array.isArray(d)) return ["the document is not an array"];
        const errors = d.flatMap((s) => [
          ...(Array.isArray(s?.relation)
            ? []
            : ["a statement has no relation list"]),
          ...(s?.target?.namespace
            ? []
            : ["a statement has no target namespace"]),
          ...(s?.target?.namespace === "android_app" &&
          !s.target.sha256_cert_fingerprints?.length
            ? [`${s.target.package_name}: no certificate fingerprint`]
            : []),
          ...[s?.target?.sha256_cert_fingerprints ?? []]
            .flat()
            .filter((f) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i.test(f))
            .map((f) => `not a SHA-256 fingerprint: ${f}`),
        ]);
        if (ctx.isLocal || errors.length) return errors;
        // Android asks Google, so what Google can read is what counts.
        const res = await ctx.http.get(
          `https://digitalassetlinks.googleapis.com/v1/statements:list?${new URLSearchParams({ "source.web.site": ctx.origin })}`,
        );
        try {
          const seen = JSON.parse(res.text);
          if (res.status === 200)
            return seen.statements?.length
              ? { ok: "Valid, and Google reads the same statements" }
              : [
                  `Google finds no valid statement${seen.errorCode ? `: ${seen.errorCode}` : ""}`,
                ];
        } catch {
          // Same as any other answer that is no answer.
        }
        return {
          left: "Run Google's statement list tester; it could not be reached.",
        };
      },
    }),
  },
  "change-password": {
    auto: "full",
    note: "Follow it while signed in, to see that it ends at the right form.",
    async run(ctx) {
      const res = await ctx.get("/.well-known/change-password");
      if (
        !res.status ||
        [401, 403, 429].includes(res.status) ||
        res.status >= 500
      )
        return unknown(`Answers ${res.status || res.error}`);
      // Password managers use this second URL to tell a real answer from a catch-all.
      const control = await ctx.follow(
        "/.well-known/resource-that-should-not-exist-whose-status-code-should-not-be-200",
      );
      const location = res.headers.location;
      if (res.status >= 300 && res.status < 400 && location) {
        const end = await ctx.follow("/.well-known/change-password");
        // The same redirect for a name that cannot exist is a catch-all.
        if (end.status === 404 || end.url === control.url)
          return na("No change-password redirect");
        return verdict({
          errors: [
            ...(control.status === 200
              ? [
                  "Every unknown well-known path answers 200, so password managers ignore the redirect",
                ]
              : []),
            ...(trouble(end) === "broken" ? [answers(end.url, end)] : []),
          ],
          concerns: [301, 308].includes(res.status)
            ? [`A permanent ${res.status}; use 302 or 303`]
            : [],
          ok: `Redirects to ${location}`,
        });
      }
      if (res.status === 200 && control.status !== 200)
        return pass("Answers with a page of its own");
      return na(
        hasLogin(ctx)
          ? "Not set up, although the site has a password login; worth adding"
          : "Not set up; only needed with user accounts",
      );
    },
  },
  "gpc-json": {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/gpc.json",
      absent: "No gpc.json",
      validate: (d, ctx) => {
        const errors = [
          ...(typeof d?.gpc === "boolean"
            ? []
            : ['"gpc" is not true or false']),
          ...(d?.lastUpdate && Number.isNaN(Date.parse(d.lastUpdate))
            ? ['"lastUpdate" is not a date']
            : []),
        ];
        const after = ctx.browser?.gpc?.requests;
        const still = after ? trackersIn(after) : [];
        if (d?.gpc === true && still.length)
          errors.push(
            `Promises to honour the signal, but still loads ${still.join(", ")} with Sec-GPC: 1`,
          );
        return {
          errors,
          ok:
            d?.gpc && after
              ? "Honours the signal, and no known tracker loads with it"
              : `gpc is ${d?.gpc}`,
          left:
            d?.gpc && !after
              ? "The file is a promise; run the scan with a browser to test it."
              : null,
        };
      },
    }),
  },
  nodeinfo: {
    auto: "full",
    async run(ctx, t) {
      return jsonDocument({
        path: "/.well-known/nodeinfo",
        absent: "Not a federated server",
        async validate(d) {
          const links = Array.isArray(d?.links)
            ? d.links.filter((l) => l?.href && l?.rel)
            : [];
          if (!links.length) return ["no links"];
          const doc = URL.canParse(links[0].href)
            ? await json(ctx, links[0].href)
            : { state: "absent" };
          if (doc.state !== "ok")
            return [`${links[0].href} is not a readable NodeInfo document`];
          return requireKeys(doc.data, ["version", "software", "protocols"]);
        },
      })(ctx, t);
    },
  },
  "oauth-authorization-server": {
    auto: "partial",
    left: "Run a full authorisation flow.",
    run: jsonDocument({
      path: "/.well-known/oauth-authorization-server",
      absent: "Not an OAuth authorisation server",
      validate: (d, ctx) =>
        provider(ctx, d, [
          ...requireKeys(d, ["issuer", "response_types_supported"]),
          ...urlErrors(d, [
            "issuer",
            "authorization_endpoint",
            "token_endpoint",
            "jwks_uri",
          ]),
          ...(d?.issuer && String(d.issuer).replace(/\/$/, "") !== ctx.origin
            ? [`issuer is ${d.issuer}, not ${ctx.origin}`]
            : []),
        ]),
    }),
  },
  "oauth-protected-resource": {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/oauth-protected-resource",
      absent: "Not an OAuth-protected API",
      async validate(d, ctx) {
        const errors = [
          ...requireKeys(d, ["resource"]),
          ...urlErrors(d, ["resource", "jwks_uri"]),
          ...(await gone(ctx, [d?.authorization_servers ?? []].flat())),
        ];
        if (errors.length) return errors;
        const res = await ctx.http.get(d.resource);
        const pointer = res.headers["www-authenticate"] ?? "";
        if (res.status !== 401)
          return {
            left: `Check that a 401 names this file in resource_metadata; ${d.resource} answers a plain request with ${res.status || res.error}.`,
          };
        return /resource_metadata=/.test(pointer)
          ? { ok: "Valid, and the 401 of the resource points here" }
          : {
              concerns: [
                `${d.resource} answers 401 without resource_metadata in WWW-Authenticate`,
              ],
            };
      },
    }),
  },
  "openid-configuration": {
    auto: "partial",
    left: "Run a full sign-in.",
    run: jsonDocument({
      path: "/.well-known/openid-configuration",
      absent: "Not an OpenID provider",
      validate: (d, ctx) =>
        provider(ctx, d, [
          ...requireKeys(d, [
            "issuer",
            "authorization_endpoint",
            "jwks_uri",
            "response_types_supported",
            "subject_types_supported",
            "id_token_signing_alg_values_supported",
          ]),
          ...(d?.issuer && String(d.issuer).replace(/\/$/, "") !== ctx.origin
            ? [`issuer is ${d.issuer}, not ${ctx.origin}`]
            : []),
        ]),
    }),
  },
  "passkey-endpoints": {
    auto: "full",
    async run(ctx, t) {
      const first = await ctx.get("/.well-known/passkey-endpoints");
      const outcome = await jsonDocument({
        path: "/.well-known/passkey-endpoints",
        absent: "No passkey-endpoints; only relevant with passkey sign-in",
        validate: async (d, ctx) =>
          isObject(d)
            ? [
                ...urlErrors(d, ["enroll", "manage", "prfUsageDetails"]),
                ...(await gone(ctx, [d.enroll, d.manage, d.prfUsageDetails])),
              ]
            : ["the document is not an object"],
      })(ctx, t);
      return first.status >= 300 &&
        first.status < 400 &&
        outcome.result === "pass"
        ? fail("Answers with a redirect, which the specification forbids")
        : outcome;
    },
  },
  "traffic-advice": {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/traffic-advice",
      absent: "No traffic-advice, so prefetch proxies assume consent",
      contentType: /application\/trafficadvice\+json/i,
      validate(d) {
        if (!Array.isArray(d)) return ["the document is not an array"];
        return d.flatMap((a) => [
          ...(a?.user_agent ? [] : ["an entry has no user_agent"]),
          ...(a?.fraction !== undefined && !(a.fraction >= 0 && a.fraction <= 1)
            ? [`fraction ${a.fraction} is not between 0 and 1`]
            : []),
        ]);
      },
    }),
  },
  webauthn: {
    auto: "full",
    run: jsonDocument({
      path: "/.well-known/webauthn",
      absent: "No related origins declared",
      validate(d) {
        if (!Array.isArray(d?.origins)) return ['no "origins" array'];
        return d.origins
          .filter(
            (o) =>
              typeof o !== "string" ||
              !URL.canParse(o) ||
              new URL(o).origin !== o,
          )
          .map((o) => `not an origin: ${o}`);
      },
    }),
  },
  webfinger: {
    auto: "partial",
    left: "Look up a real account.",
    async run(ctx) {
      const res = await ctx.follow(
        `/.well-known/webfinger?resource=${encodeURIComponent(`acct:spec-scan@${ctx.host}`)}`,
      );
      const bare = await ctx.follow("/.well-known/webfinger");
      if (res.status === 200 && /json/.test(res.headers["content-type"] ?? ""))
        return /jrd\+json/.test(res.headers["content-type"])
          ? pass("Answers with a JRD")
          : warn(
              `Answers as "${res.headers["content-type"]}", not application/jrd+json`,
            );
      // RFC 7033 asks for 400 when the resource parameter is missing.
      return bare.status === 400
        ? pass("Present: rejects a request without a resource")
        : na("No WebFinger endpoint");
    },
  },
  "well-known-overview": {
    auto: "full",
    async run(ctx) {
      const res = await ctx.follow("/.well-known/spec-scan-unknown-name");
      if (!res.status) return unknown(res.error);
      if (res.status === 200)
        return fail(
          "Unknown /.well-known/ names answer 200, so no client can tell what exists",
        );
      const names = [
        "security.txt",
        "change-password",
        "api-catalog",
        "openid-configuration",
        "gpc.json",
      ];
      const found = [];
      for (const n of names) {
        const r = await ctx.follow(`/.well-known/${n}`);
        if (r.status === 200) found.push(n);
      }
      // Names the site itself mentions in its links, headers and scripts.
      const used = new Set(
        [
          ...ctx.pages.flatMap((p) => [
            ...p.linkHeader.map((l) => l.href),
            ...p
              .$("[href]")
              .toArray()
              .map((el) => p.resolve(el.attribs.href)),
          ]),
          ...[...ctx.js.matchAll(/["'`](\/\.well-known\/[\w.-]+)/g)].map(
            (m) => ctx.origin + m[1],
          ),
        ]
          .filter(
            (u) => u && URL.canParse(u) && new URL(u).origin === ctx.origin,
          )
          .map(
            (u) => new URL(u).pathname.match(/^\/\.well-known\/([^/]+)/)?.[1],
          )
          .filter(Boolean),
      );
      const odd = [...used].filter((n) => !REGISTERED.has(n));
      if (odd.length)
        return warn(
          `Uses names that are not known to be registered: ${odd.join(", ")}`,
          "Check IANA's Well-Known URIs registry; anything custom belongs at an ordinary path",
        );
      return found.length
        ? pass(
            `Unknown names answer ${res.status}; ${count(found.length, "known name")} in use: ${found.join(", ")}`,
          )
        : warn("Nothing published under /.well-known/, not even security.txt");
    },
  },
};
