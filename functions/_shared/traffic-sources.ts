import { matchBotName } from "./bot-detect";

const PREVIEW_CLIENTS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Slack", /\bSlackbot-LinkExpanding\b/i],
  ["Facebook / Messenger / Instagram", /\bfacebookexternalhit\b/i],
  ["LinkedIn", /\bLinkedInBot\b/i],
  ["WhatsApp", /^WhatsApp\//i],
  ["Telegram", /\bTelegramBot\b/i],
  ["Discord", /\bDiscordbot\b/i],
  ["Pinterest", /\bPinterestbot\b/i],
  ["Teams / Skype", /\bskypeuripreview\b/i],
  ["X", /\bTwitterbot\b/i],
];

const IN_APP_BROWSERS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Facebook", /\bFB(?:AN|AV|_IAB)\//i],
  ["Instagram", /\bInstagram[ /]/i],
  ["LinkedIn", /\bLinkedInApp\b/i],
];

const GOOGLE_SEARCH_HOSTS = new Set([
  "google.com",
  "google.co.uk",
  "google.co.jp",
  "google.nl",
  "google.de",
  "google.fr",
  "google.be",
  "google.ca",
  "google.com.au",
  "google.es",
  "google.it",
  "google.co.in",
  "google.com.br",
  "google.com.mx",
  "google.co.nz",
  "google.ie",
  "google.ch",
  "google.at",
  "google.pl",
]);
const OTHER_SEARCH_HOSTS = new Map([
  ["bing.com", "Bing"],
  ["duckduckgo.com", "DuckDuckGo"],
  ["search.brave.com", "Brave Search"],
  ["ecosia.org", "Ecosia"],
  ["search.yahoo.com", "Yahoo Search"],
]);

type TrafficSource = {
  kind: "landing" | "preview" | "crawler";
  source: string;
  product?: string;
};

function parseReferrer(value: string | null): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function searchSource(referrer: URL | null): string | undefined {
  if (!referrer) return;
  if (
    referrer.protocol === "android-app:" &&
    referrer.hostname === "com.google.android.googlequicksearchbox" &&
    referrer.pathname === "/https/www.google.com"
  ) {
    return "Google Search";
  }
  if (referrer.protocol !== "https:" && referrer.protocol !== "http:") return;
  const host = referrer.hostname.replace(/^www\./, "");
  return GOOGLE_SEARCH_HOSTS.has(host)
    ? "Google Search"
    : OTHER_SEARCH_HOSTS.get(host);
}

export function classifyTrafficSource(
  request: Request,
  response: Response,
): TrafficSource | null {
  if (
    request.method !== "GET" ||
    !response.ok ||
    !/^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")
  )
    return null;

  const url = new URL(request.url);
  if (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))
    return null;

  const headers = request.headers;
  if (
    /\b(?:prefetch|prerender)\b/i.test(
      `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`,
    )
  )
    return null;

  const ua = headers.get("user-agent") ?? "";
  const preview = PREVIEW_CLIENTS.find(([, pattern]) => pattern.test(ua));
  if (preview) return { kind: "preview", source: preview[0] };

  const cf = request.cf as IncomingRequestCfProperties | undefined;
  const botName = matchBotName(ua);
  if (botName) return { kind: "crawler", source: botName };
  if (cf?.verifiedBot || cf?.botManagement?.verifiedBot) {
    return { kind: "crawler", source: "Cloudflare verified bot" };
  }
  if (headers.get("signature-agent")?.trim()) {
    return { kind: "crawler", source: "Signature-Agent claim" };
  }
  const automated =
    /\b(?:[a-z]+bot|crawler|spider|curl|wget|uptimerobot)\b/i.exec(ua);
  if (automated) {
    // Keep the identifying product (including names like example-crawler)
    // and numeric version, dropping browser details, URLs and comments.
    const prefix =
      ua
        .slice(0, automated.index)
        .slice(-64)
        .match(/[a-z][a-z0-9-]*-$/i)?.[0] ?? "";
    const version =
      ua
        .slice(automated.index + automated[0].length)
        .match(/^\/\d+(?:\.\d+)*/)?.[0] ?? "";
    return {
      kind: "crawler",
      source: "Other automated client",
      product: (prefix + automated[0] + version).slice(0, 96),
    };
  }

  const destination = headers.get("sec-fetch-dest");
  if (destination && destination !== "document") return null;
  const fetchSite = headers.get("sec-fetch-site");
  const referrer = parseReferrer(headers.get("referer"));
  if (
    fetchSite === "same-origin" ||
    fetchSite === "same-site" ||
    referrer?.hostname === url.hostname
  )
    return null;

  const search = searchSource(referrer);
  if (search) return { kind: "landing", source: search };

  const inApp =
    /^Mozilla\//i.test(ua) &&
    IN_APP_BROWSERS.find(([, pattern]) => pattern.test(ua));
  if (inApp) return { kind: "landing", source: `${inApp[0]} in-app browser` };

  const external =
    referrer?.protocol === "https:" || referrer?.protocol === "http:";
  return {
    kind: "landing",
    source: external ? "Other referral" : "Unknown or direct",
  };
}

export function logTrafficSource(
  request: Request,
  response: Response,
  dataset?: AnalyticsEngineDataset,
): void {
  if (!dataset || new URL(request.url).hostname !== "specification.website")
    return;

  try {
    const traffic = classifyTrafficSource(request, response);
    if (traffic) {
      dataset.writeDataPoint({
        indexes: [`${traffic.kind}:${traffic.source}`],
        blobs: [traffic.kind, traffic.source, traffic.product ?? ""],
      });
    }
  } catch {
    // Serve the response even when analytics is unavailable.
  }
}
