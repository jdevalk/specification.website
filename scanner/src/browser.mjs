// What only a real browser can answer: computed styles, focus behaviour, layout
// shift, cookies set by scripts, what opens and closes, and the axe-core rules.
import axe from "axe-core";
import * as cheerio from "cheerio";
import { chromium } from "playwright-core";
import { RISKY } from "./crawl.mjs";
import {
  BACKGROUND,
  FOCUSED,
  FORCED,
  MOVING,
  PAGE,
  PHONE,
  RECORD,
  STILL,
  TEXT_BOXES,
} from "./inpage.mjs";
import { analyseImages, dataUrl, openPixels } from "./pixels.mjs";
import { headerRules } from "./speculation.mjs";
import { refuseCookies, tryWidgets } from "./widgets.mjs";

const DESKTOP = { viewport: { width: 1350, height: 900 } };
const PHONE_SIZE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
};
// Every page gets the accessibility rules; the slower probes stop here.
const MAX_PROBED = 10;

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
    storage: (() => {
      try {
        return Object.keys(localStorage);
      } catch {
        return [];
      }
    })(),
  };
};

function launcher(ctx, options) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  return (args = []) =>
    chromium.launch({
      args,
      ...(options.browserPath ? { executablePath: options.browserPath } : {}),
      ...(proxy && !ctx.isLocal ? { proxy: { server: proxy } } : {}),
    });
}

/** Where the home page links to once its scripts have run. */
export async function renderedLinks(ctx, options) {
  let browser;
  try {
    browser = await launcher(ctx, options)();
    return await inTime(
      withPage(browser, {}, async (page) => {
        await goto(page, ctx.home.url);
        return page.evaluate(() =>
          [...document.querySelectorAll("a[href]")]
            .map((a) => a.href)
            .filter((href) => href.startsWith(`${location.origin}/`)),
        );
      }),
    );
  } catch {
    // The full inspection reports what is wrong with the browser.
    return [];
  } finally {
    await browser?.close();
  }
}

export async function inspectInBrowser(ctx, options) {
  let browser;
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const launch = launcher(ctx, options);
  try {
    browser = await launch();
  } catch (e) {
    return { error: `no browser available: ${e.message.split("\n")[0]}` };
  }
  try {
    const found = await inspect(browser, ctx);
    if (ctx.isHttps && !proxy) found.quic = await overQuic(launch, ctx);
    return found;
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

async function withPage(browser, contextOptions, fn) {
  const context = await browser.newContext(contextOptions);
  try {
    return await fn(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

const PATIENCE = 90_000;

/** No page may hold up the scan, whatever its scripts do. */
function inTime(promise) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`took longer than ${PATIENCE / 1000} s`)),
      PATIENCE,
    );
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Run jobs a few at a time. A job that fails yields null and a note. */
async function pool(jobs, size, failed) {
  const out = new Array(jobs.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < jobs.length) {
        const i = next++;
        const [name, job] = jobs[i];
        try {
          out[i] = await inTime(job());
        } catch (e) {
          failed.push(`${name}: ${e.message.split("\n")[0]}`);
        }
      }
    }),
  );
  return out;
}

async function inspect(browser, ctx) {
  // Alone, because anything running beside them would distort the timings.
  const main = await inTime(inspectHome(browser, ctx));
  const failed = [];
  const [slow] = await pool(
    [["slow connection", () => slowLoad(browser, ctx)]],
    1,
    failed,
  );

  const pixels = await openPixels(browser);
  const rules = {
    risky: RISKY.source,
    byPage: new Map(),
  };
  for (const p of ctx.pages)
    rules.byPage.set(
      p.url,
      (await headerRules(ctx, p)).map((r) => r.text),
    );
  const found = {
    violations: new Map(),
    incomplete: new Map(),
    passes: new Set(),
    scanned: [],
    failed: [],
  };
  const probed = ctx.pages.slice(0, MAX_PROBED);
  const per = (name, list, fn) =>
    list.map((p) => [`${name}, ${p.url}`, () => fn(p)]);

  const visits = await pool(
    per("visit", ctx.pages, (p) => visit(browser, p, rules, found, pixels)),
    3,
    found.failed,
  );
  const seen = new Set();
  const [once, phones, modes, plain] = await Promise.all([
    pool(
      [
        ["Sec-GPC", () => withGpc(browser, ctx)],
        ["cookie banner", () => refuseCookies(browser, ctx, { goto })],
        [
          "offline",
          async () => (main.serviceWorker ? offline(browser, ctx) : null),
        ],
        ["images", () => analyseImages(ctx, pixels)],
      ],
      1,
      failed,
    ),
    pool(
      per("phone", probed, (p) => phone(browser, p)),
      1,
      failed,
    ),
    pool(
      per("display modes", probed, (p) => display(browser, p, pixels)),
      1,
      failed,
    ),
    pool(
      per("no JavaScript", probed, (p) => noScript(browser, p)),
      1,
      failed,
    ),
  ]);
  // One at a time: each page skips the widgets an earlier one had, and
  // response times measured beside other work would mean little.
  const widgets = await pool(
    per("widgets", probed, (p) =>
      tryWidgets(browser, p.url, { goto, seen, axeSource: axe.source }),
    ),
    1,
    failed,
  );
  await pixels.close();

  for (const w of widgets.filter(Boolean))
    for (const t of w.widgets)
      for (const v of t.axe ?? [])
        note(
          found.violations,
          v,
          w.url,
          v.nodes.map((html) => ({ html: `${html} (inside "${t.label}")` })),
        );
  for (const m of modes.filter(Boolean))
    for (const v of m.dark?.violations ?? [])
      note(found.violations, v, `${m.url} in dark mode`, v.nodes);

  const [gpc, consent, offlineResult, images] = once;
  const kept = (list) => list.filter(Boolean);
  return {
    ...main,
    slow,
    gpc,
    consent,
    offline: offlineResult,
    images,
    visits: kept(visits),
    phones: kept(phones),
    modes: kept(modes),
    noScript: kept(plain),
    widgets: kept(widgets),
    axe: found,
    failed,
  };
}

function note(map, rule, url, nodes) {
  const entry = map.get(rule.id) ?? { id: rule.id, help: rule.help, nodes: [] };
  entry.nodes.push(
    ...nodes.map((n) => ({
      url,
      html: n.html.slice(0, 180),
      target: n.target?.flat().join(" ") ?? "",
    })),
  );
  map.set(rule.id, entry);
}

/** Tab through a page and describe every stop. */
async function walkFocus(page, { max = 30, compare = true } = {}) {
  await page.evaluate(STILL);
  const stops = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(FOCUSED);
    if (!f || f.isFrame) break;
    if (stops[0]?.id === f.id && stops.length > 1) break;
    if (stops.at(-1)?.id === f.id) return { stops, trapped: f };
    if (compare && !f.visible && f.onScreen)
      f.visible = await focusChangesPixels(page, f);
    stops.push(f);
  }
  return { stops, trapped: null };
}

function inspectHome(browser, ctx) {
  return withPage(browser, DESKTOP, async (page, context) => {
    await context.addInitScript(RECORD);
    const requests = [];
    const consoleErrors = [];
    const sockets = [];
    page.on("request", (r) =>
      requests.push({ url: r.url(), type: r.resourceType() }),
    );
    page.on("websocket", (w) => sockets.push(w.url()));
    page.on("console", (m) => {
      if (/error|warning/.test(m.type()))
        consoleErrors.push(m.text().slice(0, 300));
    });
    page.on("pageerror", (e) =>
      consoleErrors.push(String(e.message).slice(0, 300)),
    );
    await goto(page, ctx.home.url);
    const facts = await page.evaluate(FACTS);
    const vitals = await page.evaluate(() => {
      const { lcp, cls, tasks, events } = window.__scan;
      return { lcp, cls, tasks, events };
    });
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
    // Chrome reports unused preloads three seconds after the load event.
    if (ctx.home.rel("preload").length) await page.waitForTimeout(3500);
    return {
      facts,
      vitals,
      cookies,
      serviceWorker,
      requests,
      consoleErrors,
      sockets,
    };
  });
}

/** One page as a desktop visitor gets it: facts, axe-core, then the Tab key. */
function visit(browser, target, rules, found, pixels) {
  return withPage(browser, DESKTOP, async (page, context) => {
    await context.addInitScript(RECORD);
    await goto(page, target.url);
    target.dom = cheerio.load(await page.content());
    const facts = await page.evaluate(PAGE, {
      risky: rules.risky,
      documents: rules.byPage.get(target.url) ?? [],
    });
    // evaluate() goes through the debugger, so a strict CSP cannot block axe.
    await page.evaluate(axe.source);
    const result = await page.evaluate(() =>
      window.axe.run(document, {
        resultTypes: ["violations", "incomplete"],
        rules: { "target-size": { enabled: true } },
      }),
    );
    found.scanned.push(target.url);
    result.passes.forEach((r) => found.passes.add(r.id));
    for (const kind of ["violations", "incomplete"])
      for (const rule of result[kind])
        if (rule.id !== "color-contrast" || kind === "violations")
          note(found[kind], rule, target.url, rule.nodes);
    const contrast = await measureContrast(
      page,
      result.incomplete.find((r) => r.id === "color-contrast")?.nodes ?? [],
      pixels,
    );
    await page.evaluate(() => {
      scrollTo({ top: 0, behavior: "instant" });
      document.activeElement?.blur();
    });
    // Reload, so that Tab starts from the top of an untouched page.
    await goto(page, target.url);
    const focus = await walkFocus(page);
    return { url: target.url, ...facts, contrast, focus };
  });
}

/** Text over images and gradients: hide the text, then read the pixels behind it. */
async function measureContrast(page, nodes, pixels) {
  const out = { measured: [], undecided: [] };
  const single = nodes.filter(
    (n) => n.target.length === 1 && typeof n.target[0] === "string",
  );
  for (const n of nodes)
    if (!single.includes(n)) out.undecided.push(n.html.slice(0, 160));
  for (const n of single.slice(15)) out.undecided.push(n.html.slice(0, 160));
  await page.evaluate(STILL);
  for (const node of single.slice(0, 15)) {
    const [t] = await page
      .evaluate(TEXT_BOXES, [node.target[0]])
      .catch(() => []);
    if (!t) continue;
    const view = page.viewportSize();
    const x = Math.max(0, t.box.x);
    const y = Math.max(0, t.box.y);
    const clip = {
      x,
      y,
      width: Math.min(view.width - x, t.box.width),
      height: Math.min(view.height - y, t.box.height),
    };
    // Gradient-filled and shadowed text has no single colour to compare.
    if (t.clipped || t.shadow || clip.width < 1 || clip.height < 1) {
      out.undecided.push(t.html);
      continue;
    }
    const paint = (colour) =>
      page.evaluate(
        ([selector, value]) => {
          for (const el of [
            document.querySelector(selector),
            ...document.querySelectorAll(`:is(${selector}) *`),
          ])
            if (value) {
              el.style.setProperty("color", value, "important");
              el.style.setProperty(
                "-webkit-text-fill-color",
                value,
                "important",
              );
            } else {
              el.style.removeProperty("color");
              el.style.removeProperty("-webkit-text-fill-color");
            }
        },
        [t.selector, colour],
      );
    await paint("transparent");
    const shot = await page.screenshot({ clip });
    await paint(null);
    const low = await pixels.run("contrast", dataUrl(shot), t.colour, t.needed);
    if (low === null) out.undecided.push(t.html);
    else out.measured.push({ html: t.html, low, needed: t.needed });
  }
  return out;
}

/** Fast 3G-like conditions and a slower processor, home page only. */
function slowLoad(browser, ctx) {
  return withPage(browser, PHONE_SIZE, async (page, context) => {
    await context.addInitScript(RECORD);
    const session = await context.newCDPSession(page);
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(ctx.home.url, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(1500);
    return page.evaluate(() => ({
      fcp:
        performance.getEntriesByName("first-contentful-paint")[0]?.startTime ??
        null,
      ttfb: performance.getEntriesByType("navigation")[0].responseStart,
      cls: window.__scan.cls,
      fontShift: window.__scan.fontShift,
    }));
  });
}

function phone(browser, target) {
  return withPage(browser, PHONE_SIZE, async (page, context) => {
    await context.addInitScript(RECORD);
    await goto(page, target.url);
    const facts = await page.evaluate(PHONE);
    const { stops } = await walkFocus(page, { compare: false });
    // Half of a small laptop screen in CSS pixels, which is what 200% zoom gives.
    await page.setViewportSize({ width: 640, height: 400 });
    await goto(page, target.url);
    const zoomed = await walkFocus(page, { compare: false });
    return {
      url: target.url,
      ...facts,
      obscured: [
        ...stops.filter((s) => s.obscured).map((s) => `phone: ${s.html}`),
        ...zoomed.stops
          .filter((s) => s.obscured)
          .map((s) => `200% zoom: ${s.html}`),
      ],
    };
  });
}

/** Dark mode, forced colours and reduced motion. */
async function display(browser, target, pixels) {
  const out = { url: target.url };
  // Each has a browser context of its own, so they need not wait.
  await Promise.all([
    withPage(browser, { ...DESKTOP, colorScheme: "light" }, async (page) => {
      await goto(page, target.url);
      const light = await page.evaluate(BACKGROUND);
      await page.emulateMedia({ colorScheme: "dark" });
      await goto(page, target.url);
      const dark = await page.evaluate(BACKGROUND);
      out.dark = { differs: light !== dark, violations: [] };
      if (light === dark) return;
      // axe-core takes an unpainted page for white, which it is not in dark mode.
      await page.evaluate((canvas) => {
        const root = document.documentElement;
        const clear = (el) =>
          /^(transparent|rgba\(0, 0, 0, 0\))$/.test(
            getComputedStyle(el).backgroundColor,
          );
        if (clear(root) && clear(document.body))
          root.style.backgroundColor = canvas;
      }, dark);
      await page.evaluate(axe.source);
      const r = await page.evaluate(() =>
        window.axe.run(document, {
          runOnly: ["color-contrast"],
          resultTypes: ["violations"],
        }),
      );
      out.dark.violations = r.violations;
    }),
    withPage(browser, { ...DESKTOP, forcedColors: "active" }, async (page) => {
      await goto(page, target.url);
      out.forced = await page.evaluate(FORCED);
      const { stops } = await walkFocus(page, { max: 15 });
      out.forced.focus = stops
        .filter((s) => !s.visible && s.onScreen)
        .map((s) => s.html);
    }),
    withPage(browser, { ...DESKTOP, reducedMotion: "reduce" }, async (page) => {
      await goto(page, target.url);
      out.moving = await page.evaluate(MOVING);
      // Late images change a page once; what moves by itself keeps changing.
      out.changed = 1;
      let before = await page.screenshot({ animations: "allow" });
      for (let i = 0; i < 2 && out.changed; i++) {
        await page.waitForTimeout(800);
        const now = await page.screenshot({ animations: "allow" });
        const share = before.equals(now)
          ? 0
          : await pixels.run("changed", dataUrl(before), dataUrl(now));
        out.changed = Math.min(out.changed, share);
        before = now;
      }
    }),
  ]);
  return out;
}

function noScript(browser, target) {
  return withPage(browser, { javaScriptEnabled: false }, async (page) => {
    await goto(page, target.url);
    // Locators work without page scripts; evaluate() in the page does not need them.
    return {
      url: target.url,
      text: (await page.locator("body").innerText()).replace(/\s+/g, " ").trim()
        .length,
      links: await page.locator("a[href]").count(),
      deadForms: await page
        .locator(
          "form:not(:has(button:not([type=button]),input[type=submit],input[type=image]))",
        )
        .filter({ visible: true })
        .count(),
    };
  });
}

function withGpc(browser, ctx) {
  return withPage(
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
  );
}

/** With a service worker in charge, pull the plug and reload. */
function offline(browser, ctx) {
  return withPage(browser, DESKTOP, async (page, context) => {
    await goto(page, ctx.home.url);
    await page.evaluate(() =>
      Promise.race([
        navigator.serviceWorker.ready.then(() => {}),
        new Promise((r) => setTimeout(r, 5000)),
      ]),
    );
    // The first load precedes the worker; the second runs through it.
    await goto(page, ctx.home.url);
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: "load", timeout: 10000 });
      const text = await page.locator("body").innerText();
      return { works: text.trim().length > 0 };
    } catch {
      return { works: false };
    }
  });
}

/** Only success counts: a blocked UDP port here says nothing about the site. */
async function overQuic(launch, ctx) {
  if (!/\bh3=/.test(ctx.home.headers["alt-svc"] ?? "")) return null;
  let browser;
  try {
    browser = await launch([
      `--origin-to-force-quic-on=${ctx.host}:${new URL(ctx.origin).port || 443}`,
    ]);
    return await withPage(browser, {}, async (page) => {
      await page.goto(ctx.home.url, { timeout: 10000 });
      return page.evaluate(
        () =>
          performance.getEntriesByType("navigation")[0].nextHopProtocol ===
          "h3",
      );
    });
  } catch {
    return null;
  } finally {
    await browser?.close();
  }
}
