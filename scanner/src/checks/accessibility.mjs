import {
  NO_BROWSER,
  axe,
  count,
  fail,
  feature,
  fromVisits,
  leaving,
  noForm,
  manual,
  na,
  pass,
  perPage,
  unknown,
  verdict,
  warn,
} from "../outcome.mjs";
import { langCheck } from "./foundations.mjs";

const OVERLAYS = {
  "acsbapp.com": "accessiBe",
  "acsbap.com": "accessiBe",
  "userway.org": "UserWay",
  "equalweb.com": "EqualWeb",
  "audioeye.com": "AudioEye",
  "accessibilityserver.org": "UserWay",
  "adally.com": "Adally",
  "maxaccess.io": "MaxAccess",
};

const TEXT_INPUT =
  "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]):not([type=image]):not([type=reset]):not([type=file]):not([type=range]):not([type=color])";

// WHATWG autofill field names.
const AUTOFILL = new Set(
  `off on name honorific-prefix given-name additional-name family-name honorific-suffix nickname
  username new-password current-password one-time-code organization-title organization street-address
  address-line1 address-line2 address-line3 address-level4 address-level3 address-level2 address-level1
  country country-name postal-code cc-name cc-given-name cc-additional-name cc-family-name cc-number
  cc-exp cc-exp-month cc-exp-year cc-csc cc-type transaction-currency transaction-amount language
  bday bday-day bday-month bday-year sex url photo tel tel-country-code tel-national tel-area-code
  tel-local tel-local-prefix tel-local-suffix tel-extension email impp webauthn`.split(
    /\s+/,
  ),
);

/** Every menu, dialog or panel button the browser tried, with its page. */
export const triggersOf = (ctx) =>
  (ctx.browser?.widgets ?? []).flatMap((w) =>
    w.widgets.map((t) => ({ ...t, url: w.url })),
  );

/** Dialogs that exist, but that nothing the scanner may press would open. */
export const unopened = (ctx) => {
  const list = [
    ...new Set((ctx.browser?.widgets ?? []).flatMap((w) => w.dialogs)),
  ];
  return list.length
    ? `Open by hand and test with the keyboard: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` and ${list.length - 3} more` : ""}`
    : null;
};

const hasForms = (ctx) => ctx.pages.some((p) => p.dom(TEXT_INPUT).length);

export default {
  "accessibility-overlays": {
    auto: "full",
    run(ctx) {
      const urls = [
        ...(ctx.browser?.requests ?? []).map((r) => r.url),
        ...ctx.pages.flatMap((p) =>
          p
            .dom("script[src]")
            .toArray()
            .map((el) => p.resolve(el.attribs.src)),
        ),
      ].filter(Boolean);
      const found = new Set();
      for (const u of urls) {
        const host = URL.canParse(u) ? new URL(u).hostname : "";
        for (const [domain, name] of Object.entries(OVERLAYS))
          if (host === domain || host.endsWith(`.${domain}`)) found.add(name);
      }
      return found.size
        ? fail(`Accessibility overlay loaded: ${[...found].join(", ")}`)
        : pass("No known accessibility overlay");
    },
  },
  "accessible-authentication": {
    auto: "partial",
    left: "Log in with a password manager only, and look for puzzles or codes to transcribe.",
    run(ctx) {
      const errors = perPage(ctx, (p) =>
        p
          .dom("input[type=password]")
          .toArray()
          .flatMap((el) => [
            /return\s+false|preventDefault/.test(el.attribs.onpaste ?? "") &&
              "a password field blocks paste",
            el.attribs.autocomplete === "off" &&
              "a password field sets autocomplete=off",
          ])
          .filter(Boolean),
      );
      if (errors.length) return fail(errors[0], errors.slice(1));
      return ctx.pages.some((p) => p.dom("input[type=password]").length)
        ? manual(
            "Password fields allow paste and autofill; walk through the login",
          )
        : na("No login form on the scanned pages");
    },
  },
  "aria-usage": {
    auto: "partial",
    left: "Check custom widgets with a screen reader.",
    needs: "browser",
    run: axe([
      "aria-allowed-attr",
      "aria-allowed-role",
      "aria-conditional-attr",
      "aria-deprecated-role",
      "aria-dialog-name",
      "aria-hidden-body",
      "aria-hidden-focus",
      "aria-prohibited-attr",
      "aria-required-attr",
      "aria-required-children",
      "aria-required-parent",
      "aria-roles",
      "aria-valid-attr",
      "aria-valid-attr-value",
    ]),
  },
  autofill: {
    auto: "partial",
    left: "Fill sign-in, sign-up and checkout using autofill only.",
    run(ctx) {
      if (!hasForms(ctx)) return na("No text fields on the scanned pages");
      const errors = [];
      const concerns = [];
      for (const p of ctx.pages)
        for (const el of p.dom("input,select,textarea").toArray()) {
          const { autocomplete, type, name = "" } = el.attribs;
          if (autocomplete) {
            const bad = autocomplete
              .toLowerCase()
              .split(/\s+/)
              .filter(
                (x) =>
                  x &&
                  !AUTOFILL.has(x) &&
                  !/^(section-.+|shipping|billing|home|work|mobile|fax|pager)$/.test(
                    x,
                  ),
              );
            if (bad.length)
              errors.push(
                `${p.url}: autocomplete="${autocomplete}" is not a standard token`,
              );
          } else if (/^(email|tel|password)$/.test(type ?? ""))
            concerns.push(
              `${p.url}: <input type="${type}" name="${name}"> has no autocomplete`,
            );
        }
      return verdict({
        errors,
        concerns,
        ok: "Fields use standard autocomplete tokens",
      });
    },
  },
  "captions-and-transcripts": {
    auto: "partial",
    left: "Watch with the sound off, then listen with the screen off.",
    needs: "browser",
    run(ctx) {
      const media = ctx.browser.visits.flatMap((v) =>
        v.media.map((m) => ({ ...m, url: v.url })),
      );
      const players = ctx.pages.some(
        (p) => p.dom('iframe[src*="youtube"], iframe[src*="vimeo"]').length,
      );
      const videos = media.filter(
        (m) => m.tag === "video" && !(m.muted && m.autoplay && !m.controls),
      );
      const bare = videos.filter(
        (v) => !v.tracks.some((k) => k === "captions" || k === "subtitles"),
      );
      if (bare.length)
        return fail(
          `${count(bare.length, "video")} without a captions track`,
          bare.map((v) => `${v.url}: ${v.html}`),
        );
      if (players)
        return manual("Embedded players found; check their captions");
      if (media.some((m) => m.tag === "audio"))
        return manual("Audio found; check that a transcript is next to it");
      return videos.length
        ? pass("Every video has captions")
        : na("No audio or video found");
    },
  },
  "color-contrast": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { visits, modes } = ctx.browser;
      const known = axe(["color-contrast"])(ctx);
      const measured = visits.flatMap((v) =>
        v.contrast.measured.map((m) => ({ ...m, url: v.url })),
      );
      const say = (m) =>
        `${m.url}: under ${m.needed}:1 on ${Math.round(m.low * 100)}% of the background: ${m.html}`;
      const bad = measured.filter((m) => m.low > 0.5);
      const partly = measured.filter((m) => m.low > 0.05 && m.low <= 0.5);
      if (known.result === "fail" || bad.length)
        return leaving(
          known.result === "fail"
            ? known
            : fail(
                `Text over an image or gradient is hard to read (${count(bad.length, "element")})`,
                bad.map(say),
              ),
        );
      const faint = fromVisits(ctx, (v) => v.faintFields);
      const undecided = visits.flatMap((v) =>
        v.contrast.undecided.map((h) => `${v.url}: ${h}`),
      );
      const outcome =
        known.result === "unknown"
          ? known
          : verdict({
              concerns: [
                ...faint.map((f) => `The edge of a field is too faint: ${f}`),
                ...partly.map(say),
              ],
              ok: `Text and field edges have enough contrast on ${count(visits.length, "page")}${modes.some((m) => m.dark?.differs) ? ", in light and dark mode" : ""}`,
            });
      return leaving(
        outcome,
        undecided.length &&
          `Look at ${count(undecided.length, "piece")} of text whose background could not be measured, such as ${undecided[0]}`,
      );
    },
  },
  "consistent-help": {
    auto: "full",
    run(ctx) {
      const pages = ctx.crawl.pages;
      if (pages.length < 2) return unknown("Needs at least two pages");
      const placed = pages.filter((p) => p.help);
      if (!placed.length) return na("No recognisable help link found");
      const places = new Map();
      for (const p of placed)
        places.set(p.help, [...(places.get(p.help) ?? []), p.url]);
      return places.size > 1
        ? warn(
            `The help link moves between ${[...places.keys()].join(" and ")}`,
            [...places].map(([where, urls]) => `${where}: ${urls[0]}`),
          )
        : pass(
            `The help link is always in ${placed[0].help} (${count(placed.length, "page")})`,
          );
    },
  },
  "contrast-color": {
    auto: "full",
    run: feature(
      "css",
      /contrast-color\s*\(/,
      "contrast-color()",
      "color-contrast measures the pairs in use",
    ),
  },
  "css-state-selectors": {
    auto: "full",
    run(ctx) {
      if (!hasForms(ctx)) return na("No text fields on the scanned pages");
      const early = fromVisits(ctx, (v) => v.early);
      const plain = /:invalid/.test(ctx.css.replace(/:user-invalid/g, ""));
      if (early.length && plain)
        return fail(
          "Fields are styled as invalid before anyone has typed",
          early,
        );
      if (/:user-(in)?valid/.test(ctx.css))
        return pass(":user-invalid or :user-valid is in use");
      if (!plain) return na("No CSS validation states in use");
      return leaving(
        warn("Styles use :invalid, which can flag fields before anyone types"),
        !ctx.browser?.visits && NO_BROWSER,
      );
    },
  },
  "data-tables": {
    auto: "full",
    note: "Listen to a table with a screen reader.",
    needs: "browser",
    run: (ctx) =>
      ctx.pages.some((p) => p.dom("table").length)
        ? axe(
            [
              "td-headers-attr",
              "th-has-data-cells",
              "scope-attr-valid",
              "td-has-header",
              "table-duplicate-name",
            ],
            {
              extra: (c) =>
                perPage(c, (p) =>
                  p
                    .dom("table:not([role=presentation]):not([role=none])")
                    .toArray()
                    .filter((el) => !p.dom(el).find("th").length)
                    .map(() => "a table has no <th>"),
                ),
            },
          )(ctx)
        : na("No tables on the scanned pages"),
  },
  "document-language": {
    auto: "full",
    run: langCheck,
  },
  "dragging-movements": {
    auto: "partial",
    left: "Complete each drag task with single clicks only.",
    run: (ctx) =>
      ctx.pages.some(
        (p) => p.dom('[draggable="true"], input[type=range]').length,
      )
        ? manual("Draggable controls found; check for a click alternative")
        : na("No draggable controls found in the HTML"),
  },
  "empty-links-buttons": {
    auto: "full",
    needs: "browser",
    run: axe(
      ["link-name", "button-name", "input-button-name", "input-image-alt"],
      {
        ok: "Every link and button has an accessible name",
      },
    ),
  },
  "focus-indicators": {
    auto: "partial",
    left: "Judge whether the indicator is clear enough to spot.",
    needs: "browser",
    run(ctx) {
      const { visits, modes } = ctx.browser;
      const stops = visits.flatMap((v) =>
        v.focus.stops.map((s) => ({ ...s, url: v.url })),
      );
      if (!stops.length) return unknown("Nothing on any page took focus");
      const invisible = stops.filter((s) => !s.visible && s.onScreen);
      const forced = modes.flatMap((m) =>
        (m.forced?.focus ?? []).map((h) => `${m.url}: ${h}`),
      );
      return verdict({
        errors: invisible.length
          ? [
              `${invisible.length} of ${stops.length} focus stops look the same focused and unfocused`,
              ...invisible.map((s) => `${s.url}: ${s.html}`),
            ]
          : [],
        concerns: forced.map(
          (f) =>
            `Focus disappears when the visitor forces their own colours, ${f}`,
        ),
        ok: `All ${stops.length} focus stops on ${count(visits.length, "page")} change when focused`,
      });
    },
  },
  "focus-not-obscured": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { visits, phones } = ctx.browser;
      const hidden = [
        ...fromVisits(ctx, (v) =>
          v.focus.stops.filter((s) => s.obscured).map((s) => s.html),
        ),
        ...phones.flatMap((p) => p.obscured.map((o) => `${p.url}, ${o}`)),
      ];
      if (!visits.some((v) => v.focus.stops.length))
        return unknown("Nothing on any page took focus");
      return hidden.length
        ? fail(
            `${count(hidden.length, "focused control")} hidden behind fixed or sticky content`,
            hidden,
          )
        : pass(
            "No focused control is covered on a first visit, on a desktop, a phone or at 200% zoom",
          );
    },
  },
  "forced-colors": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const say = (key, what) =>
        ctx.browser.modes.flatMap((m) =>
          (m.forced?.[key] ?? []).map((h) => `${m.url}: ${what} ${h}`),
        );
      if (!ctx.browser.modes.some((m) => m.forced))
        return unknown("No page could be shown with forced colours");
      return verdict({
        errors: [
          ...say("icons", "a control is only an icon, and it disappears:"),
          ...say("focus", "the focus indicator disappears:"),
        ],
        concerns: [
          ...say("decoration", "an icon beside text disappears:"),
          ...say("fields", "a field has no visible edge:"),
          ...(/forced-color-adjust\s*:\s*none/.test(ctx.css)
            ? [
                "forced-color-adjust: none opts parts of the page out of the visitor's palette",
              ]
            : []),
        ],
        ok: "Icons, fields and focus indicators survive forced colours",
      });
    },
  },
  "form-errors": {
    auto: "manual",
    unless: noForm,
    left: "Submit each form with bad data and check that errors are announced. The scanner never submits forms.",
  },
  "form-labels": {
    auto: "full",
    needs: "browser",
    run: axe(
      [
        "label",
        "select-name",
        "form-field-multiple-labels",
        "aria-input-field-name",
        "aria-toggle-field-name",
      ],
      {
        ok: "Every form control has a label",
      },
    ),
  },
  "hidden-until-found": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const closed = fromVisits(ctx, (v) => v.collapsed);
      if (closed.length)
        return warn(
          "Find-in-page cannot reach the text in collapsed panels",
          closed,
        );
      if (ctx.pages.some((p) => p.dom('[hidden="until-found"]').length))
        return pass('Collapsed panels use hidden="until-found"');
      return ctx.pages.some((p) => p.dom("details").length)
        ? pass("Collapsed text is in <details>, which find-in-page opens")
        : na("No collapsed text found");
    },
  },
  "image-alt-text": {
    auto: "partial",
    left: "Judge whether each alt text says what the image is for.",
    run(ctx) {
      const errors = perPage(ctx, (p) =>
        p
          .dom("img:not([alt])")
          .toArray()
          .filter((el) => !p.dom(el).closest("noscript").length)
          .map((el) => `no alt on ${el.attribs.src ?? "an image"}`),
      );
      const concerns = perPage(ctx, (p) =>
        p
          .dom("img[alt]")
          .toArray()
          .filter((el) =>
            /^(image|photo|picture|img|logo|\S+\.(jpe?g|png|webp|gif|svg|avif))$/i.test(
              el.attribs.alt.trim(),
            ),
          )
          .map((el) => `alt="${el.attribs.alt}" says nothing useful`),
      );
      const total = ctx.pages.reduce((n, p) => n + p.dom("img").length, 0);
      if (!total) return na("No <img> elements on the scanned pages");
      return verdict({
        errors,
        concerns,
        ok: `All ${total} images have an alt attribute`,
      });
    },
  },
  "inert-attribute": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const modals = triggersOf(ctx).filter((t) => t.modal);
      const escaped = modals.filter((t) => t.focusEscaped);
      if (escaped.length)
        return fail(
          "Focus leaves an open modal and reaches the page behind it",
          escaped.map((t) => `${t.url}: "${t.label}" → ${t.focusEscaped}`),
        );
      const rest = unopened(ctx);
      if (modals.length)
        return leaving(
          pass(`Focus stays inside ${count(modals.length, "open modal")}`),
          rest,
        );
      return rest ? manual(rest) : na("No modal overlay found");
    },
  },
  "keyboard-navigation": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { visits, widgets } = ctx.browser;
      const errors = [];
      for (const v of visits) {
        if (v.focus.trapped)
          errors.push(
            `${v.url}: Tab does not move past ${v.focus.trapped.html}`,
          );
        else if (
          !v.focus.stops.length &&
          ctx.pages
            .find((p) => p.url === v.url)
            ?.dom("a[href],button,input:not([type=hidden]),select,textarea")
            .length
        )
          errors.push(`${v.url}: nothing can be reached with Tab`);
      }
      const tried = triggersOf(ctx);
      for (const t of tried)
        if (t.byMouse)
          errors.push(
            `${t.url}: "${t.label}" opens with a mouse, but not with Enter: ${t.html}`,
          );
      const concerns = perPage(ctx, (p) =>
        p
          .dom("[tabindex]")
          .toArray()
          .filter((el) => Number(el.attribs.tabindex) > 0)
          .map(
            (el) =>
              `tabindex="${el.attribs.tabindex}" on <${el.name}> overrides the natural order`,
          ),
      );
      for (const t of tried)
        if (t.stuck)
          concerns.push(
            `${t.url}: "${t.label}" does not close with Escape or a second press`,
          );
      const scroll = axe(["scrollable-region-focusable"])(ctx);
      if (scroll.result === "fail") return scroll;
      const opened = tried.filter((t) => t.byKeyboard).length;
      const untried = widgets.reduce((n, w) => n + w.untried, 0);
      return leaving(
        verdict({
          errors,
          concerns,
          ok: `Tab works on ${count(visits.length, "page")}${opened ? `, and ${count(opened, "menu or panel", "menus and panels")} open with Enter` : ""}`,
        }),
        untried &&
          `Try the other ${count(untried, "menu or panel", "menus and panels")}; the scanner stops at ten a page`,
      );
    },
  },
  "link-text": {
    auto: "partial",
    left: "Read the links alone and see whether each still makes sense.",
    run(ctx) {
      const vague =
        /^(click here|here|read more|more|learn more|this|link|this link|continue|details|lees meer|klik hier|hier|mehr|weiterlesen|en savoir plus|leer más)[.…»›>→\s]*$/i;
      const errors = perPage(ctx, (p) =>
        p
          .dom("a[href]")
          .toArray()
          .filter(
            (el) =>
              vague.test(p.dom(el).text().trim()) &&
              !el.attribs["aria-label"] &&
              !el.attribs["aria-labelledby"],
          )
          .map((el) => `"${p.dom(el).text().trim()}" → ${el.attribs.href}`),
      );
      const concerns = perPage(ctx, (p) => {
        const targets = new Map();
        for (const el of p.dom("main a[href]").toArray()) {
          const name = (el.attribs["aria-label"] ?? p.dom(el).text())
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
          const href = p.resolve(el.attribs.href)?.split("#")[0];
          if (!name || !href || /^\W*\d*\W*$/.test(name)) continue;
          if (!targets.has(name)) targets.set(name, new Set());
          targets.get(name).add(href);
        }
        return [...targets]
          .filter(([, urls]) => urls.size > 2)
          .map(([name, urls]) => `"${name}" leads to ${urls.size} places`);
      });
      return verdict({
        errors,
        concerns,
        ok: "No generic link text, and no text that leads to several places",
      });
    },
  },
  "mobile-form-inputs": {
    auto: "full",
    note: "Focus each field on a real phone and look at the keyboard.",
    run(ctx) {
      if (!hasForms(ctx)) return na("No text fields on the scanned pages");
      const concerns = perPage(ctx, (p) =>
        p
          .dom(TEXT_INPUT)
          .toArray()
          .filter((el) => {
            const { type = "text", inputmode, name = "", id = "" } = el.attribs;
            return (
              type === "text" &&
              !inputmode &&
              /e-?mail|phone|\btel\b/i.test(`${name} ${id}`)
            );
          })
          .map(
            (el) =>
              `"${el.attribs.name ?? el.attribs.id}" is a plain text field`,
          ),
      );
      const small = [
        ...new Set((ctx.browser?.phones ?? []).flatMap((p) => p.smallInputs)),
      ];
      if (small.length)
        concerns.push(
          ...small.map((h) => `Text under 16px makes iOS zoom in: ${h}`),
        );
      return verdict({
        concerns,
        ok: "Fields use fitting types and are 16px or larger",
      });
    },
  },
  "native-interactive-elements": {
    auto: "full",
    run(ctx) {
      const concerns = perPage(ctx, (p) =>
        p
          .dom(
            "div[role=button],span[role=button],div[role=link],span[role=link],div[onclick],span[onclick],a:not([href])[onclick]",
          )
          .toArray()
          .map(
            (el) =>
              `<${el.name}${el.attribs.role ? ` role="${el.attribs.role}"` : " onclick"}> used as a control`,
          ),
      );
      concerns.push(
        ...fromVisits(ctx, (v) => v.fakeControls).map(
          (f) => `Reacts to clicks, but not to the keyboard, ${f}`,
        ),
      );
      return leaving(
        verdict({
          concerns,
          ok: "No <div> or <span> posing as a control",
        }),
        !ctx.browser?.visits && NO_BROWSER,
      );
    },
  },
  "reduced-motion": {
    auto: "full",
    needs: "browser",
    run(ctx) {
      const { modes } = ctx.browser;
      const seen = modes.filter((m) => m.moving);
      if (!seen.length) return unknown("No page could be shown");
      const errors = seen.flatMap((m) =>
        m.moving.map(
          (a) =>
            `${m.url}: ${a.scroll ? "moves with scrolling" : "keeps running"}: ${a.name}`,
        ),
      );
      const moving = seen
        .filter((m) => !m.moving.length && m.changed > 0.001)
        .map(
          (m) =>
            `${m.url}: ${(m.changed * 100).toFixed(1)}% of the screen still changes by itself`,
        );
      if (errors.length)
        return fail(
          "Animations keep running with prefers-reduced-motion: reduce",
          errors,
        );
      if (moving.length)
        return warn(
          "Something still moves with prefers-reduced-motion: reduce",
          moving,
        );
      const animates =
        /@keyframes\b|transition(-duration)?\s*:|animation\s*:/.test(ctx.css);
      if (!animates) return na("No animation or transition found");
      return /prefers-reduced-motion/.test(ctx.css + ctx.js)
        ? pass(
            `Nothing moves by itself on ${count(seen.length, "page")}, and motion is conditional on prefers-reduced-motion`,
          )
        : warn(
            "CSS animations or transitions exist, but nothing checks prefers-reduced-motion",
          );
    },
  },
  "redundant-entry": {
    auto: "manual",
    unless: noForm,
    left: "Walk through a multi-step form and note anything you are asked for twice.",
  },
  "semantic-html": {
    auto: "partial",
    left: "Check that elements match the meaning of their content.",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const mains = p
          .dom("main, [role=main]")
          .filter((_, el) => el.attribs.hidden === undefined);
        return mains.length === 1 ? null : `${mains.length} <main> landmarks`;
      });
      const concerns = perPage(ctx, (p) =>
        ["header", "nav", "footer"]
          .filter((tag) => {
            const role = {
              header: "banner",
              nav: "navigation",
              footer: "contentinfo",
            }[tag];
            return !p.dom(`${tag}, [role=${role}]`).length;
          })
          .map((tag) => `no <${tag}>`),
      );
      return verdict({
        errors,
        concerns,
        ok: "header, nav, main and footer on every page",
      });
    },
  },
  "skip-links": {
    auto: "full",
    run(ctx) {
      const errors = perPage(ctx, (p) => {
        const links = p.dom("a[href]").toArray().slice(0, 3);
        const skip = links.find((el) => /^#./.test(el.attribs.href));
        if (!skip) return "no skip link among the first links";
        const id = decodeURIComponentSafe(skip.attribs.href.slice(1));
        return p
          .dom("[id]")
          .toArray()
          .some((el) => el.attribs.id === id)
          ? null
          : `the skip link points at #${id}, which does not exist`;
      });
      const first = ctx.browser?.visits?.find((v) => v.url === ctx.home.url)
        ?.focus.stops[0];
      const concerns =
        !errors.length && first && !first.href?.startsWith("#")
          ? [`The first Tab stop is not the skip link: ${first.html}`]
          : !errors.length && first && !first.onScreen
            ? ["The skip link stays off-screen when focused"]
            : [];
      return verdict({
        errors,
        concerns,
        ok: "A working skip link comes first on every page",
      });
    },
  },
  "status-messages": {
    auto: "partial",
    left: "Trigger each update with a screen reader running.",
    run: (ctx) =>
      ctx.pages.some(
        (p) =>
          p.dom("[aria-live],[role=status],[role=alert],[role=log],output")
            .length,
      )
        ? pass("Live regions are present in the initial HTML")
        : hasForms(ctx)
          ? manual(
              "Forms found without a live region; check how results are announced",
            )
          : na(
              "Nothing on the scanned pages updates in place, as far as the HTML shows",
            ),
  },
  "touch-target-size": {
    auto: "full",
    note: "Try the main controls one-handed on a phone.",
    needs: "browser",
    run: axe(["target-size"], {
      ok: "Targets are 24×24 px or have enough spacing",
    }),
  },
};

function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
