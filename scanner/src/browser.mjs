// What only a real browser can answer: computed styles, focus behaviour, layout
// shift, cookies set by scripts, and the axe-core accessibility rules.
import axe from "axe-core";
import * as cheerio from "cheerio";
import { chromium } from "playwright-core";

const OBSERVERS = () => {
  const s = (window.__scan = { lcp: null, cls: 0, tasks: [], events: [] });
  const observe = (type, fn) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({
        type,
        buffered: true,
      });
    } catch {
      /* unsupported entry type */
    }
  };
  observe("largest-contentful-paint", (e) => {
    s.lcp = {
      time: e.startTime,
      url: e.url || null,
      tag: e.element?.tagName ?? null,
      lazy: e.element?.getAttribute?.("loading") === "lazy",
    };
  });
  observe("layout-shift", (e) => {
    if (!e.hadRecentInput) s.cls += e.value;
  });
  observe("longtask", (e) => s.tasks.push(e.duration));
  const add = window.addEventListener;
  window.addEventListener = function (type, ...rest) {
    if (type === "unload" || type === "beforeunload") s.events.push(type);
    return add.call(this, type, ...rest);
  };
};

// Runs in the page. Describes the focused element and whether focus is visible.
const FOCUSED = () => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body || el === document.documentElement)
    return null;
  const look = (n) => {
    const c = getComputedStyle(n);
    const outline =
      c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0
        ? `${c.outlineStyle}${c.outlineWidth}${c.outlineColor}`
        : "";
    return [
      outline,
      c.boxShadow,
      c.borderColor,
      c.backgroundColor,
      c.color,
      c.textDecorationLine,
    ].join("|");
  };
  const r = el.getBoundingClientRect();
  const focused = look(el);
  const points = [
    [r.left + r.width / 2, r.top + r.height / 2],
    [r.left + 2, r.top + 2],
    [r.right - 2, r.bottom - 2],
  ].filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
  const pinned = (n) => {
    for (; n && n !== document.body; n = n.parentElement)
      if (/fixed|sticky/.test(getComputedStyle(n).position)) return true;
    return false;
  };
  const obscured =
    points.length > 0 &&
    points.every(([x, y]) => {
      const top = document.elementFromPoint(x, y);
      return top && !el.contains(top) && !top.contains(el) && pinned(top);
    });
  el.blur();
  const unfocused = look(el);
  el.focus({ preventScroll: true });
  const id = (el.dataset.scanId ??= String(Math.random()));
  return {
    id,
    html: el
      .cloneNode(false)
      .outerHTML.replace(/ data-scan-id="[^"]*"/, "")
      .slice(0, 140),
    text: (el.innerText || el.getAttribute("aria-label") || "")
      .trim()
      .slice(0, 60),
    href: el.getAttribute("href"),
    onScreen: r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0,
    isFrame: el.tagName === "IFRAME",
    visible: focused !== unfocused,
    box: { x: r.x, y: r.y, width: r.width, height: r.height },
    obscured,
  };
};

// Styles read halfway through a transition look unchanged. A constructed
// stylesheet is not subject to the page's Content-Security-Policy.
const STILL = () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*, ::before, ::after { transition: none !important; animation-play-state: paused !important; }",
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
};

/**
 * Focus can show on a pseudo-element or a wrapper, which computed styles of the
 * element miss. Only pixels settle it.
 */
async function focusChangesPixels(page, stop) {
  const margin = 8;
  const { width, height } = page.viewportSize();
  const x = Math.max(0, stop.box.x - margin);
  const y = Math.max(0, stop.box.y - margin);
  const clip = {
    x,
    y,
    width: Math.min(width - x, stop.box.width + margin * 2),
    height: Math.min(height - y, stop.box.height + margin * 2),
  };
  if (clip.width <= 0 || clip.height <= 0) return true;
  const focused = await page.screenshot({ clip });
  await page.evaluate(() => document.activeElement?.blur());
  const blurred = await page.screenshot({ clip });
  await page.evaluate(
    (id) =>
      document
        .querySelector(`[data-scan-id="${id}"]`)
        ?.focus({ preventScroll: true }),
    stop.id,
  );
  return !focused.equals(blurred);
}

const FACTS = () => {
  const nav = performance.getEntriesByType("navigation")[0];
  const describe = (el) => el.cloneNode(false).outerHTML.slice(0, 140);
  const shown = (el) => el.getClientRects().length > 0;
  return {
    compatMode: document.compatMode,
    characterSet: document.characterSet,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    protocol: nav?.nextHopProtocol ?? null,
    isolated: self.crossOriginIsolated,
    text: document.body.innerText.replace(/\s+/g, " ").trim().length,
    blocking: performance
      .getEntriesByType("resource")
      .filter((r) => r.renderBlockingStatus === "blocking")
      .map((r) => ({ url: r.name, type: r.initiatorType })),
    fakeControls: [...document.querySelectorAll("div[onclick], span[onclick]")]
      .filter(shown)
      .map(describe),
    oversized: [...document.images]
      .filter(
        (i) =>
          shown(i) &&
          i.clientWidth > 0 &&
          !/\.svg($|\?)/.test(i.currentSrc) &&
          i.naturalWidth >
            i.clientWidth * Math.max(devicePixelRatio, 2) * 1.5 &&
          i.naturalWidth - i.clientWidth > 300,
      )
      .map((i) => ({
        url: i.currentSrc.slice(0, 200),
        natural: i.naturalWidth,
        shown: i.clientWidth,
      })),
    media: [...document.querySelectorAll("video, audio")].map((m) => ({
      tag: m.tagName.toLowerCase(),
      html: describe(m),
      tracks: [...m.querySelectorAll("track")].map((t) => t.kind),
      autoplay: m.autoplay,
      muted: m.muted,
      controls: m.controls,
    })),
    storage: (() => {
      try {
        return Object.keys(localStorage);
      } catch {
        return [];
      }
    })(),
  };
};

export async function inspectInBrowser(ctx, options) {
  let browser;
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  try {
    browser = await chromium.launch({
      ...(options.browserPath ? { executablePath: options.browserPath } : {}),
      ...(proxy && !ctx.isLocal ? { proxy: { server: proxy } } : {}),
    });
  } catch (e) {
    return { error: `no browser available: ${e.message.split("\n")[0]}` };
  }
  try {
    return await inspect(browser, ctx);
  } catch (e) {
    return { error: e.message.split("\n")[0] };
  } finally {
    await browser.close();
  }
}

const goto = async (page, url) => {
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  // Long-polling pages never go idle; settling for a few seconds is enough.
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
};

async function inspect(browser, ctx) {
  // Alone, because anything running beside it would distort the timings.
  const main = await inspectHome(browser, ctx);
  const [noScript, mobile, gpc, axeResults] = await Promise.all([
    withPage(browser, { javaScriptEnabled: false }, async (page) => {
      await goto(page, ctx.home.url);
      // Locators work without page scripts; evaluate() in the page does not need them.
      return {
        text: (await page.locator("body").innerText())
          .replace(/\s+/g, " ")
          .trim().length,
        links: await page.locator("a[href]").count(),
      };
    }),
    withPage(
      browser,
      {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
      },
      async (page) => {
        await goto(page, ctx.home.url);
        return page.evaluate(() => ({
          layoutWidth: document.documentElement.scrollWidth,
          viewport: innerWidth,
          smallInputs: [...document.querySelectorAll("input,select,textarea")]
            .filter(
              (i) =>
                i.getClientRects().length &&
                !/^(hidden|checkbox|radio|range|submit|button|color|file|image|reset)$/.test(
                  i.type,
                ) &&
                parseFloat(getComputedStyle(i).fontSize) < 16,
            )
            .map((i) => i.cloneNode(false).outerHTML.slice(0, 140)),
        }));
      },
    ),
    withPage(
      browser,
      { extraHTTPHeaders: { "Sec-GPC": "1" } },
      async (page, context) => {
        await context.addInitScript(() =>
          Object.defineProperty(navigator, "globalPrivacyControl", {
            value: true,
          }),
        );
        const requests = [];
        page.on("request", (r) => requests.push(r.url()));
        await goto(page, ctx.home.url);
        return { requests };
      },
    ),
    runAxe(browser, ctx),
  ]);
  return { ...main, noScript, mobile, gpc, axe: axeResults };
}

async function withPage(browser, contextOptions, fn) {
  const context = await browser.newContext(contextOptions);
  try {
    return await fn(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

function inspectHome(browser, ctx) {
  return withPage(
    browser,
    { viewport: { width: 1350, height: 900 } },
    async (page, context) => {
      await context.addInitScript(OBSERVERS);
      const requests = [];
      const consoleErrors = [];
      page.on("request", (r) =>
        requests.push({ url: r.url(), type: r.resourceType() }),
      );
      page.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300));
      });
      page.on("pageerror", (e) =>
        consoleErrors.push(String(e.message).slice(0, 300)),
      );
      await goto(page, ctx.home.url);
      const facts = await page.evaluate(FACTS);
      const vitals = await page.evaluate(() => window.__scan);
      // Read before any interaction: nothing has been consented to yet.
      const cookies = (await context.cookies()).map((c) => ({
        name: c.name,
        domain: c.domain,
        secure: c.secure,
        httpOnly: c.httpOnly,
        sameSite: c.sameSite,
        firstParty: ctx.isFirstParty(`https://${c.domain.replace(/^\./, "")}`),
      }));
      const serviceWorker = await page.evaluate(async () => {
        const list = await navigator.serviceWorker
          ?.getRegistrations?.()
          .catch(() => []);
        return Boolean(list?.length);
      });

      await page.evaluate(STILL);
      const focus = [];
      let trapped = null;
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(FOCUSED);
        if (!f) break;
        if (f.isFrame) break;
        if (focus[0]?.id === f.id && focus.length > 1) break;
        if (focus.at(-1)?.id === f.id) {
          trapped = f;
          break;
        }
        if (!f.visible && f.onScreen)
          f.visible = await focusChangesPixels(page, f);
        focus.push(f);
      }

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload({ waitUntil: "load" });
      const motion = await page.evaluate(() =>
        document
          .getAnimations()
          .filter(
            (a) =>
              a.playState === "running" &&
              a.effect?.getComputedTiming().iterations === Infinity,
          )
          .map(
            (a) =>
              a.animationName ||
              a.effect?.target?.cloneNode(false).outerHTML.slice(0, 100) ||
              "animation",
          ),
      );
      return {
        facts,
        vitals,
        cookies,
        serviceWorker,
        requests,
        consoleErrors,
        focus: { stops: focus, trapped },
        motion,
      };
    },
  );
}

async function runAxe(browser, ctx) {
  const merged = { violations: new Map(), incomplete: new Map() };
  const passes = new Set();
  const failed = [];
  const scanned = [];
  for (const target of ctx.pages)
    await withPage(
      browser,
      { viewport: { width: 1350, height: 900 } },
      async (page) => {
        await goto(page, target.url);
        target.dom = cheerio.load(await page.content());
        // evaluate() goes through the debugger, so a strict CSP cannot block axe.
        await page.evaluate(axe.source);
        const result = await page.evaluate(() =>
          window.axe.run(document, {
            resultTypes: ["violations", "incomplete"],
            rules: { "target-size": { enabled: true } },
          }),
        );
        scanned.push(target.url);
        result.passes.forEach((r) => passes.add(r.id));
        for (const kind of ["violations", "incomplete"])
          for (const rule of result[kind]) {
            const entry = merged[kind].get(rule.id) ?? {
              id: rule.id,
              help: rule.help,
              nodes: [],
            };
            entry.nodes.push(
              ...rule.nodes.map((n) => ({
                url: target.url,
                html: n.html.slice(0, 180),
                target: n.target.flat().join(" "),
              })),
            );
            merged[kind].set(rule.id, entry);
          }
      },
    ).catch((e) => failed.push(`${target.url}: ${e.message.split("\n")[0]}`));
  return { ...merged, passes, scanned, failed };
}
