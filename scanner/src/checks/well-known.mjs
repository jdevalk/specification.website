import {
  count,
  fail,
  isObject,
  json,
  jsonDocument,
  na,
  pass,
  requireKeys,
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

const hasLogin = (ctx) =>
  ctx.pages.some((p) => p.$("input[type=password]").length);

export default {
  "api-catalog": {
    auto: "partial",
    left: "Check that every API is listed.",
    run: jsonDocument({
      path: "/.well-known/api-catalog",
      contentType: /application\/linkset\+json/i,
      validate(d) {
        if (!Array.isArray(d?.linkset)) return ['no "linkset" array'];
        return d.linkset
          .filter((c) => !isObject(c) || !c.anchor)
          .map(() => "a linkset entry has no anchor");
      },
    }),
  },
  "apple-app-site-association": {
    auto: "partial",
    left: "Open a link on a device with the app installed.",
    run: jsonDocument({
      path: "/.well-known/apple-app-site-association",
      absent: "No association file; only needed with an Apple app",
      validate: (d) =>
        isObject(d) &&
        (d.applinks || d.webcredentials || d.activitycontinuation || d.appclips)
          ? []
          : ["No applinks, webcredentials, activitycontinuation or appclips"],
    }),
  },
  "assetlinks-json": {
    auto: "partial",
    left: "Run Google's statement list tester with the app's certificate.",
    run: jsonDocument({
      path: "/.well-known/assetlinks.json",
      absent: "No assetlinks.json; only needed with an Android app",
      validate(d) {
        if (!Array.isArray(d)) return ["the document is not an array"];
        return d.flatMap((s) => [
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
        ]);
      },
    }),
  },
  "change-password": {
    auto: "partial",
    left: "Follow it while signed in.",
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
        if (end.status === 404) return na("No change-password redirect");
        return verdict({
          errors:
            control.status === 200
              ? [
                  "Every unknown well-known path answers 200, so password managers ignore the redirect",
                ]
              : [],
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
    auto: "partial",
    left: "The file is a promise; check that the site keeps it.",
    run: jsonDocument({
      path: "/.well-known/gpc.json",
      absent: "No gpc.json",
      validate: (d) => [
        ...(typeof d?.gpc === "boolean" ? [] : ['"gpc" is not true or false']),
        ...(d?.lastUpdate && Number.isNaN(Date.parse(d.lastUpdate))
          ? ['"lastUpdate" is not a date']
          : []),
      ],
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
      validate: (d, ctx) => [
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
      ],
    }),
  },
  "oauth-protected-resource": {
    auto: "partial",
    left: "Check that a 401 points here with resource_metadata.",
    run: jsonDocument({
      path: "/.well-known/oauth-protected-resource",
      absent: "Not an OAuth-protected API",
      validate: (d) => [
        ...requireKeys(d, ["resource"]),
        ...urlErrors(d, ["resource", "jwks_uri"]),
      ],
    }),
  },
  "openid-configuration": {
    auto: "partial",
    left: "Run a full sign-in.",
    run: jsonDocument({
      path: "/.well-known/openid-configuration",
      absent: "Not an OpenID provider",
      validate: (d, ctx) => [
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
      ],
    }),
  },
  "passkey-endpoints": {
    auto: "partial",
    left: "Open both links signed out.",
    async run(ctx, t) {
      const first = await ctx.get("/.well-known/passkey-endpoints");
      const outcome = await jsonDocument({
        path: "/.well-known/passkey-endpoints",
        absent: "No passkey-endpoints; only relevant with passkey sign-in",
        validate: (d) =>
          isObject(d)
            ? urlErrors(d, ["enroll", "manage", "prfUsageDetails"])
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
    auto: "partial",
    left: "Sign in on a related origin.",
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
    auto: "partial",
    left: "Check that anything custom under /.well-known/ uses a registered name.",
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
      return found.length
        ? pass(
            `Unknown names answer ${res.status}; ${count(found.length, "known name")} in use: ${found.join(", ")}`,
          )
        : warn("Nothing published under /.well-known/, not even security.txt");
    },
  },
};
