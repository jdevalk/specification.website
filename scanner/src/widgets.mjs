// Opens menus, dialogs and popovers the way a keyboard user would. Only
// elements that announce they open something are touched, and the guard keeps
// the visit read-only: no form is sent, nothing is written, no page is left.
import { RISKY } from "./crawl.mjs";
import {
  DIALOGS,
  MARK_LAYERS,
  MODEL_CONTEXT,
  OPEN,
  RECORD,
  TRIGGERS,
} from "./inpage.mjs";
import { TRACKING_COOKIE, trackersIn } from "./trackers.mjs";

const PER_PAGE = 10;

export async function guard(context) {
  const state = { locked: false };
  await context.route("**/*", (route) => {
    const request = route.request();
    const leaving =
      state.locked &&
      request.isNavigationRequest() &&
      request.frame().parentFrame() === null;
    const writes = !/^(GET|HEAD|OPTIONS)$/.test(request.method());
    const u = new URL(request.url());
    return leaving || writes || RISKY.test(u.pathname + u.search)
      ? route.abort()
      : route.continue();
  });
  await context.routeWebSocket(/.*/, (ws) => ws.close());
  return state;
}

const anyOpen = (s, before) =>
  (s.expanded && !before.expanded) ||
  (s.details && !before.details) ||
  (s.panel && !before.panel) ||
  Boolean(s.layer && !before.layer);

async function tryTrigger(page, trigger, axe) {
  const button = page.locator(`[data-scan-trigger="${trigger.index}"]`);
  const look = () => page.evaluate(OPEN, trigger);
  // Panels may animate, and some only close once that has finished, so wait for
  // the change itself rather than for a fixed time.
  const settle = async (open) => {
    let state = await look();
    for (let i = 0; i < 12 && isOpen(state, before) !== open; i++) {
      await page.waitForTimeout(100);
      state = await look();
    }
    return state;
  };
  let isOpen = anyOpen;
  const out = { ...trigger };
  await page.evaluate(MARK_LAYERS);
  const before = await look();
  if (!before.present) return null;

  await button.focus({ timeout: 1000 });
  await page.keyboard.press("Enter");
  let now = await settle(true);
  out.byKeyboard = isOpen(now, before);
  if (!out.byKeyboard) {
    await button.click({ timeout: 1500 }).catch(() => {});
    now = await settle(true);
    out.byMouse = isOpen(now, before);
    if (!out.byMouse) return out;
  }
  // Let it finish appearing: half-faded text has no contrast.
  await page.waitForTimeout(300);
  now = await look();
  if (axe) out.axe = await axe(trigger);
  // From here on, a dialog or popover that opened is the thing to watch.
  if (now.layer) isOpen = (state) => Boolean(state.layer);
  out.modal = Boolean(now.layer?.modal);
  out.dialog = Boolean(now.layer?.dialog);
  out.layer = now.layer?.html ?? null;

  if (out.modal) {
    out.focusEntered = now.layer.holdsFocus;
    out.focusEscaped = false;
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const s = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body || a === document.documentElement)
          return null;
        return {
          inside: Boolean(
            a.closest("dialog,[role=dialog],[role=alertdialog],[popover]"),
          ),
          html: a.cloneNode(false).outerHTML.slice(0, 120),
        };
      });
      if (s && !s.inside) {
        out.focusEscaped = s.html;
        break;
      }
    }
  }
  await page.keyboard.press("Escape");
  now = await settle(false);
  out.escapeCloses = !isOpen(now, before);
  if (out.escapeCloses) {
    await page.waitForTimeout(100);
    out.focusReturned = (await look()).onTrigger;
  } else {
    await button.click({ timeout: 1000 }).catch(() => {});
    out.stuck = isOpen(await settle(false), before);
  }
  return out;
}

/** Try the triggers of one page. "seen" skips those already tried elsewhere. */
export async function tryWidgets(browser, url, { goto, seen, axeSource }) {
  const context = await browser.newContext({
    viewport: { width: 1350, height: 900 },
    serviceWorkers: "block",
  });
  try {
    const state = await guard(context);
    await context.addInitScript(RECORD);
    await context.addInitScript(MODEL_CONTEXT);
    const page = await context.newPage();
    // A page's own alert() or beforeunload prompt would hang the visit.
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    await goto(page, url);
    const tools = await page.evaluate(() => window.__scan.tools);
    state.locked = true;
    // Animations stay on here: freezing them would keep panels from closing.
    const prepare = () => page.evaluate(TRIGGERS);
    const all = await prepare();
    const fresh = all.filter((t) => {
      const key = `${t.html}|${t.label}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const axe = async (trigger) => {
      if (!(await page.evaluate(() => Boolean(window.axe))))
        await page.evaluate(axeSource);
      return page.evaluate(async (t) => {
        const el = document.getElementById(t.target ?? "");
        if (!el?.checkVisibility()) return [];
        const r = await window.axe.run(el, { resultTypes: ["violations"] });
        return r.violations.map((v) => ({
          id: v.id,
          help: v.help,
          nodes: v.nodes.map((n) => n.html.slice(0, 180)),
        }));
      }, trigger);
    };
    const results = [];
    for (const trigger of fresh.slice(0, PER_PAGE)) {
      const r = await tryTrigger(page, trigger, axe).catch(() => null);
      if (r) results.push(r);
      if (!r || r.stuck) {
        // Start clean rather than test one widget through another.
        state.locked = false;
        await goto(page, url);
        state.locked = true;
        await prepare();
      }
    }
    const slow = await page.evaluate(() => window.__scan?.slow ?? []);
    const dialogs = await page.evaluate(DIALOGS);
    const opened = new Set(results.map((r) => r.layer).filter(Boolean));
    return {
      url,
      tools,
      widgets: results,
      untried: Math.max(0, fresh.length - PER_PAGE),
      dialogs: dialogs.filter((d) => ![...opened].some((o) => same(o, d))),
      slow,
    };
  } finally {
    await context.close();
  }
}

// An opened dialog gains "open" and loses "hidden", so compare what is stable.
const same = (a, b) => {
  const key = (h) =>
    `${h.match(/^<[\w-]+/)}${h.match(/ id="[^"]*"/) ?? h.match(/ class="[^"]*"/)}`;
  return key(a) === key(b);
};

const ACCEPT =
  /^\W*(accept|agree|allow|i agree|got it|yes,? i|ok(ay)?\b|akkoord|accepteer|alles accepteren|toestaan|alle akzeptieren|akzeptieren|zustimmen|tout accepter|accepter|j.accepte|aceptar|accetta|aceitar|godkänn|acceptera|tillad|accepter alle|godta|hyväksy|akceptuj|zaakceptuj)/i;
const REFUSE =
  /(reject|decline|refuse|deny|disagree|only necessary|necessary only|essential only|only essential|strictly necessary|without accepting|weiger|afwijzen|alleen noodzakelijk|ablehnen|nur notwendige|nur essenzielle|refuser|sans accepter|rechazar|rifiuta|rejeitar|recusar|avvisa|neka|endast nödvändiga|afvis|kun nødvendige|avslå|hylkää|odrzuć)/i;
const ABOUT = /cookie|consent|privacy|gdpr|tracking|toestemming|datenschutz/i;

async function findBanner(page) {
  const buttons = async (pattern) => {
    for (const frame of page.frames()) {
      const list = frame
        .locator("button,[role=button],a[href^='#'],input[type=button]")
        .filter({ hasText: pattern, visible: true });
      const n = Math.min(await list.count().catch(() => 0), 5);
      for (let i = 0; i < n; i++) {
        const b = list.nth(i);
        const about = await b
          .evaluate((el, re) => {
            const about = new RegExp(re, "i");
            let node = el;
            for (let up = 0; node && up < 8; up++) {
              if (node === document.body)
                return window !== window.top && about.test(node.innerText);
              if (about.test(node.innerText ?? "")) {
                const text = node.innerText.length;
                return text < 4000;
              }
              node = node.parentElement ?? node.getRootNode().host;
            }
            return false;
          }, ABOUT.source)
          .catch(() => false);
        if (about) return b;
      }
    }
    return null;
  };
  const accept = await buttons(ACCEPT);
  return { accept, refuse: await buttons(REFUSE) };
}

/** Refuse cookies where the site asks, then see what happens on the next page view. */
export async function refuseCookies(browser, ctx, { goto }) {
  const context = await browser.newContext({
    viewport: { width: 1350, height: 900 },
    serviceWorkers: "block",
  });
  try {
    const state = await guard(context);
    const page = await context.newPage();
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    await goto(page, ctx.home.url);
    const { accept, refuse } = await findBanner(page);
    if (!accept && !refuse) return { banner: false };
    if (!refuse)
      return {
        banner: true,
        refuse: null,
        accept: (await accept.innerText()).trim().slice(0, 60),
      };
    const label = (await refuse.innerText()).trim().slice(0, 60);
    state.locked = true;
    await refuse.click({ timeout: 3000 });
    await page.waitForTimeout(1000);
    state.locked = false;
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await goto(page, ctx.home.url);
    const cookies = (await context.cookies()).filter((c) =>
      TRACKING_COOKIE.test(c.name),
    );
    const again = await findBanner(page);
    return {
      banner: true,
      refuse: label,
      trackers: trackersIn(requests),
      cookies: cookies.map((c) => `cookie ${c.name} (${c.domain})`),
      asksAgain: Boolean(again.refuse),
    };
  } finally {
    await context.close();
  }
}
