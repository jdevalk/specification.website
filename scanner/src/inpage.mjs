// Code that is sent into the page under test. Each function must stand alone.

/** Before any page script: remember what cannot be read back later. */
export const RECORD = () => {
  const s = (window.__scan = {
    lcp: null,
    cls: 0,
    fontShift: 0,
    fonts: [],
    tasks: [],
    events: [],
    slow: [],
    violations: [],
    clicks: new Set(),
    tools: [],
  });
  const observe = (type, fn, extra = {}) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({
        type,
        buffered: true,
        ...extra,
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
    if (e.hadRecentInput) return;
    s.cls += e.value;
    if (s.fonts.some((t) => e.startTime >= t - 20 && e.startTime - t < 150))
      s.fontShift += e.value;
  });
  observe("longtask", (e) => s.tasks.push(e.duration));
  observe(
    "event",
    (e) => {
      if (e.interactionId) s.slow.push({ name: e.name, ms: e.duration });
    },
    { durationThreshold: 200 },
  );
  document.fonts?.addEventListener("loadingdone", (e) => {
    if (e.fontfaces?.length) s.fonts.push(performance.now());
  });
  document.addEventListener("securitypolicyviolation", (e) => {
    s.violations.push({
      directive: e.effectiveDirective,
      blocked: e.blockedURI,
      enforced: e.disposition === "enforce",
    });
  });
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (type === "click" && this instanceof Element) s.clicks.add(this);
    if (
      (type === "unload" || type === "beforeunload") &&
      (this === window || this === undefined)
    )
      s.events.push(type);
    return add.call(this ?? window, type, ...rest);
  };
};

/** A stand-in for WebMCP, so that the tools a page offers can be read. */
export const MODEL_CONTEXT = () => {
  if (document.modelContext || navigator.modelContext) return;
  const tools = window.__scan.tools;
  const keep = (t) => {
    tools.push({
      name: String(t?.name ?? ""),
      description: String(t?.description ?? ""),
      schema: t?.inputSchema === undefined ? null : typeof t.inputSchema,
      executable: typeof t?.execute === "function",
    });
    return Promise.resolve();
  };
  const context = Object.assign(new EventTarget(), {
    registerTool: keep,
    provideContext: (c) => (c?.tools ?? []).forEach(keep),
    clearContext: () => {},
  });
  for (const host of [navigator, document])
    Object.defineProperty(host, "modelContext", {
      value: context,
      configurable: true,
    });
};

// Styles read halfway through a transition look unchanged. A constructed
// stylesheet is not subject to the page's Content-Security-Policy.
export const STILL = () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*, ::before, ::after { transition: none !important; animation-play-state: paused !important; }",
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
};

/** Describes the focused element, and whether focus shows on it. */
export const FOCUSED = () => {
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
      .outerHTML.replace(/ data-scan-[a-z]+="[^"]*"/g, "")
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

/** Facts about one page as a visitor gets it, before anything is touched. */
export const PAGE = (rules) => {
  const shown = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const html = (el) => el.cloneNode(false).outerHTML.slice(0, 160);
  const INTERACTIVE =
    "a[href],button,input,select,textarea,label,summary,option,video,audio,iframe,[role=button],[role=link],[role=menuitem],[role=tab],[role=option],[role=checkbox],[role=radio],[role=switch],[tabindex]:not([tabindex^='-'])";

  // React binds at the root, but marks each clickable element with an onclick.
  const clickable = new Set([
    ...window.__scan.clicks,
    ...[...document.querySelectorAll("div,span,li,td,img,p,section")].filter(
      (el) => el.onclick,
    ),
  ]);
  const fakeControls = [...clickable].filter(
    (el) =>
      el.isConnected &&
      shown(el) &&
      getComputedStyle(el).cursor === "pointer" &&
      !el.closest(INTERACTIVE) &&
      !el.querySelector(INTERACTIVE),
  );

  const paint = document.createElement("canvas").getContext("2d", {
    willReadFrequently: true,
  });
  const rgba = (colour) => {
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = "#000";
    paint.fillStyle = colour;
    paint.fillRect(0, 0, 1, 1);
    return [...paint.getImageData(0, 0, 1, 1).data];
  };
  const channel = (v) =>
    (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const luminance = ([r, g, b]) =>
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const ratio = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const backdrop = (el) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const c = getComputedStyle(n);
      if (c.backgroundImage !== "none") return null;
      const colour = rgba(c.backgroundColor);
      if (colour[3] === 255) return colour;
      if (colour[3] > 0) return null;
    }
    return [255, 255, 255, 255];
  };
  const fields = [
    ...document.querySelectorAll(
      "input:not([type=hidden],[type=submit],[type=button],[type=reset],[type=image],[type=checkbox],[type=radio],[type=range],[type=color],[type=file]),select,textarea",
    ),
  ].filter(shown);

  // WCAG 1.4.11: the edge of a field, by border or by fill, needs 3:1.
  const faintFields = fields.flatMap((el) => {
    const c = getComputedStyle(el);
    const behind = backdrop(el);
    if (!behind || c.boxShadow !== "none" || c.backgroundImage !== "none")
      return [];
    const edges = ["Top", "Right", "Bottom", "Left"]
      .filter(
        (s) =>
          c[`border${s}Style`] !== "none" &&
          parseFloat(c[`border${s}Width`]) >= 1,
      )
      .map((s) => rgba(c[`border${s}Color`]))
      .filter((x) => x[3] === 255);
    const fill = rgba(c.backgroundColor);
    if (fill[3] > 0 && fill[3] < 255) return [];
    const best = Math.max(
      1,
      ...edges.map((e) => ratio(e, behind)),
      fill[3] ? ratio(fill, behind) : 1,
    );
    return best < 3 ? [`${best.toFixed(1)}:1 around ${html(el)}`] : [];
  });

  // Styled as wrong before anyone typed: drop the constraint, and see if the
  // look changes.
  const early = fields
    .filter((el) => el.matches(":invalid") && !el.value)
    .filter((el) => {
      const look = () => {
        const c = getComputedStyle(el);
        return [
          c.borderColor,
          c.backgroundColor,
          c.outlineColor,
          c.boxShadow,
          c.color,
        ].join();
      };
      const before = look();
      const required = el.getAttribute("required");
      el.removeAttribute("required");
      const after = look();
      if (required !== null) el.setAttribute("required", required);
      return before !== after;
    })
    .map(html);

  const collapsed = [
    ...document.querySelectorAll("[aria-expanded=false][aria-controls]"),
  ].flatMap((b) => {
    if (b.closest("nav,header,[role=menubar],[role=combobox]")) return [];
    if (b.matches("input,[aria-haspopup]")) return [];
    const panel = document.getElementById(b.getAttribute("aria-controls"));
    if (!panel || panel.closest("details,dialog,[popover]")) return [];
    if (panel.checkVisibility() || panel.textContent.trim().length < 80)
      return [];
    return panel.getAttribute("hidden") === "until-found" ? [] : [html(b)];
  });

  const speculated = [];
  const own = [
    ...document.querySelectorAll('script[type="speculationrules"]'),
  ].map((s) => s.textContent);
  const matches = (where, a) => {
    if (!where) return false;
    if (where.and) return where.and.every((w) => matches(w, a));
    if (where.or) return where.or.some((w) => matches(w, a));
    if (where.not) return !matches(where.not, a);
    if (where.href_matches)
      return [where.href_matches]
        .flat()
        .some((p) =>
          (typeof p === "string"
            ? new URLPattern(p, document.baseURI)
            : new URLPattern({ baseURL: document.baseURI, ...p })
          ).test(a.href),
        );
    if (where.selector_matches)
      return [where.selector_matches].flat().some((q) => a.matches(q));
    return false;
  };
  const risky = new RegExp(rules.risky, "i");
  const dangerous = [...document.querySelectorAll("a[href]")].filter((a) =>
    risky.test(a.pathname + a.search),
  );
  for (const source of [...own, ...rules.documents])
    try {
      const parsed = JSON.parse(source);
      for (const kind of ["prefetch", "prerender"])
        for (const rule of parsed[kind] ?? [])
          for (const a of dangerous)
            if (
              rule.urls?.some(
                (u) => new URL(u, document.baseURI).href === a.href,
              )
                ? true
                : rule.where
                  ? matches(rule.where, a)
                  : false
            )
              speculated.push(`${kind} rule matches ${a.href}`);
    } catch {
      /* the check reports rules that do not parse */
    }

  return {
    fakeControls: fakeControls.map(html),
    faintFields,
    early,
    collapsed,
    speculated: [...new Set(speculated)],
    violations: window.__scan.violations.slice(),
    unload: window.__scan.events.includes("unload"),
    media: [...document.querySelectorAll("video,audio")].map((m) => ({
      tag: m.tagName.toLowerCase(),
      html: html(m),
      tracks: [...m.querySelectorAll("track")].map((t) => t.kind),
      autoplay: m.autoplay,
      muted: m.muted,
      controls: m.controls,
    })),
    text: document.body.innerText.replace(/\s+/g, " ").trim(),
  };
};

/** Text whose background axe cannot work out: where it sits and its colour. */
export const TEXT_BOXES = (selectors) =>
  selectors.flatMap((selector) => {
    const el = document.querySelector(selector);
    if (!el || !el.checkVisibility()) return [];
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    const c = getComputedStyle(el);
    const size = parseFloat(c.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(c.fontWeight) >= 700);
    return [
      {
        selector,
        html: el.cloneNode(false).outerHTML.slice(0, 160),
        colour: c.webkitTextFillColor || c.color,
        shadow: c.textShadow !== "none",
        clipped: /text/.test(c.webkitBackgroundClip ?? ""),
        needed: large ? 3 : 4.5,
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      },
    ];
  });

/** Buttons that say they open something. Links and form buttons are left alone. */
export const TRIGGERS = () => {
  const never =
    /\b(delete|remove|buy|order|pay|purchase|checkout|subscribe|unsubscribe|log ?out|sign ?out|send|submit|verwijder|bestel|betaal|uitloggen|löschen|kaufen|abmelden|supprimer|acheter)\b/i;
  const out = [];
  for (const el of document.querySelectorAll(
    "summary,button[aria-expanded],button[aria-haspopup],[role=button][aria-expanded],[role=button][aria-haspopup],button[popovertarget],button[commandfor]",
  )) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.disabled)
      continue;
    if (el.getAttribute("aria-expanded") === "true") continue;
    if (el.matches("[role=combobox]") || (el.form && el.type === "submit"))
      continue;
    const label = (el.getAttribute("aria-label") || el.innerText || "").trim();
    if (never.test(label)) continue;
    const command = el.getAttribute("command") ?? "";
    if (command.startsWith("--") || /close|hide/.test(command)) continue;
    el.dataset.scanTrigger = String(out.length);
    const target =
      el.getAttribute("popovertarget") ||
      el.getAttribute("commandfor") ||
      el.getAttribute("aria-controls")?.split(/\s+/)[0] ||
      null;
    out.push({
      index: out.length,
      target,
      popover: el.hasAttribute("popovertarget"),
      invoker: el.hasAttribute("commandfor"),
      details: el.tagName === "SUMMARY",
      html: el
        .cloneNode(false)
        .outerHTML.replace(/ data-scan-trigger="\d+"/, "")
        .slice(0, 160),
      label: label.slice(0, 60),
    });
  }
  return out;
};

/** What is open right now, seen from one trigger. */
export const OPEN = ({ index, target }) => {
  const el = document.querySelector(`[data-scan-trigger="${index}"]`);
  const visible = (n) => n?.checkVisibility({ visibilityProperty: true });
  const panel = target && document.getElementById(target);
  const layers = [
    ...document.querySelectorAll(
      "dialog,[role=dialog],[role=alertdialog],[popover]",
    ),
  ].filter(visible);
  const layer =
    (panel && layers.find((l) => l === panel || l.contains(panel))) ||
    layers.find((l) => !l.hasAttribute("data-scan-before"));
  const active = document.activeElement;
  return {
    present: Boolean(el?.isConnected),
    expanded: el?.getAttribute("aria-expanded") === "true",
    details: Boolean(el?.closest("details")?.open),
    // A wrapper with nothing in it counts as visible, but shows nothing.
    panel: Boolean(
      visible(panel) &&
      [panel, ...panel.children].some((n) => n.offsetWidth && n.offsetHeight),
    ),
    layer: layer
      ? {
          modal:
            layer.matches("dialog:modal") ||
            layer.getAttribute("aria-modal") === "true",
          dialog: layer.matches("dialog,[role=dialog],[role=alertdialog]"),
          holdsFocus: layer.contains(active),
          html: layer.cloneNode(false).outerHTML.slice(0, 160),
        }
      : null,
    onTrigger: active === el,
  };
};

export const MARK_LAYERS = () =>
  document
    .querySelectorAll("dialog,[role=dialog],[role=alertdialog],[popover]")
    .forEach((n) => {
      if (n.checkVisibility({ visibilityProperty: true }))
        n.setAttribute("data-scan-before", "");
    });

/** Dialogs in the page that no trigger opened. */
export const DIALOGS = () =>
  [...document.querySelectorAll("dialog,[role=dialog],[role=alertdialog]")].map(
    (d) => d.cloneNode(false).outerHTML.slice(0, 160),
  );

/** Things that disappear when the visitor's own palette takes over. */
export const FORCED = () => {
  const shown = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const html = (el) => el.cloneNode(false).outerHTML.slice(0, 160);
  const probe = document.createElement("div");
  probe.style.color = "Canvas";
  document.body.append(probe);
  const canvas = getComputedStyle(probe).color;
  probe.remove();
  const bordered = (el) => {
    const c = getComputedStyle(el);
    return (
      ["Top", "Right", "Bottom", "Left"].some(
        (s) =>
          c[`border${s}Style`] !== "none" &&
          parseFloat(c[`border${s}Width`]) > 0,
      ) ||
      (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0)
    );
  };
  const lost = [
    ...document.querySelectorAll("a *,button *,a,button,[role=img]"),
  ].filter((el) => {
    const c = getComputedStyle(el);
    return (
      (c.maskImage ?? "none") !== "none" &&
      shown(el) &&
      el.clientWidth > 4 &&
      c.backgroundColor === canvas
    );
  });
  // Beside visible text a missing icon is a pity; on its own it is the control.
  const labelled = (el) =>
    Boolean((el.closest("a,button") ?? el).innerText.trim());
  return {
    icons: lost.filter((el) => !labelled(el)).map(html),
    decoration: lost.filter(labelled).map(html),
    fields: [
      ...document.querySelectorAll(
        "input:not([type=hidden],[type=submit],[type=button],[type=image],[type=checkbox],[type=radio],[type=range]),textarea,select",
      ),
    ]
      .filter((el) => shown(el) && !bordered(el) && !bordered(el.parentElement))
      .map(html),
  };
};

export const MOVING = () =>
  document.getAnimations().flatMap((a) => {
    if (a.playState !== "running") return [];
    const name =
      a.animationName ||
      a.effect?.target?.cloneNode(false).outerHTML.slice(0, 100) ||
      "animation";
    if (
      typeof ScrollTimeline !== "undefined" &&
      a.timeline instanceof ScrollTimeline
    )
      return [{ name, scroll: true }];
    return a.effect?.getComputedTiming().iterations === Infinity
      ? [{ name, scroll: false }]
      : [];
  });

export const PHONE = () => ({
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
  lcp: window.__scan?.lcp ?? null,
});

export const BACKGROUND = () => {
  for (const el of [document.body, document.documentElement]) {
    const c = getComputedStyle(el);
    if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor))
      return c.backgroundColor;
  }
  // Nothing painted: the browser's own canvas shows, which color-scheme changes.
  const probe = document.createElement("span");
  probe.style.color = "Canvas";
  document.documentElement.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
};
