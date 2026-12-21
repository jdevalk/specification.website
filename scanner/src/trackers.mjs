// Hosts whose purpose is tracking or analytics. Matched on the registrable
// name or any subdomain. Deliberately short: a wrong entry accuses a site.
const TRACKERS = {
  "google-analytics.com": "Google Analytics",
  "analytics.google.com": "Google Analytics",
  "googletagmanager.com": "Google Tag Manager",
  "doubleclick.net": "Google Ads",
  "googlesyndication.com": "Google Ads",
  "googleadservices.com": "Google Ads",
  "facebook.net": "Meta Pixel",
  "connect.facebook.net": "Meta Pixel",
  "clarity.ms": "Microsoft Clarity",
  "bat.bing.com": "Microsoft Ads",
  "hotjar.com": "Hotjar",
  "hotjar.io": "Hotjar",
  "fullstory.com": "FullStory",
  "mouseflow.com": "Mouseflow",
  "segment.io": "Segment",
  "segment.com": "Segment",
  "mixpanel.com": "Mixpanel",
  "amplitude.com": "Amplitude",
  "criteo.com": "Criteo",
  "criteo.net": "Criteo",
  "taboola.com": "Taboola",
  "outbrain.com": "Outbrain",
  "analytics.tiktok.com": "TikTok Pixel",
  "ads-twitter.com": "X Ads",
  "ads.linkedin.com": "LinkedIn Insight",
  "snap.licdn.com": "LinkedIn Insight",
  "hs-analytics.net": "HubSpot",
  "adnxs.com": "Xandr",
  "scorecardresearch.com": "Comscore",
  "quantserve.com": "Quantcast",
};

const COOKIELESS = {
  "plausible.io": "Plausible",
  "usefathom.com": "Fathom",
  "simpleanalytics.com": "Simple Analytics",
  "simpleanalyticscdn.com": "Simple Analytics",
  "goatcounter.com": "GoatCounter",
  "umami.is": "Umami",
  "cloudflareinsights.com": "Cloudflare Web Analytics",
};

export const TRACKING_COOKIE =
  /^(_ga|_gid|_gat|_gcl_|_fbp|_fbc|_hj|_clck|_clsk|_uet|_tt|_pin_|_scid|_pk_id|_mkto|__hstc|hubspotutk|ajs_|mp_|amp_|amplitude|IDE$|MUID$|NID$|fr$|bcookie|li_)/;

const lookup = (table) => (urls) => {
  const found = new Set();
  for (const url of urls) {
    if (!URL.canParse(url)) continue;
    const host = new URL(url).hostname;
    for (const [domain, name] of Object.entries(table))
      if (host === domain || host.endsWith(`.${domain}`)) found.add(name);
  }
  return [...found];
};

export const trackersIn = lookup(TRACKERS);
export const cookielessIn = lookup(COOKIELESS);
