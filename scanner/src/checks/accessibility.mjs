import {
  axe,
  count,
  fail,
  feature,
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
      const media = ctx.browser.facts.media;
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
          bare.map((v) => v.html),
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
    auto: "partial",
    left: "Check text over images and gradients, and non-text contrast.",
    needs: "browser",
    run: axe(["color-contrast"]),
  },
  "consistent-help": {
    auto: "partial",
    left: "Check the pages with a different layout: checkout, login, errors.",
    run(ctx) {
      if (ctx.pages.length < 2) return unknown("Needs at least two pages");
      const where = ctx.pages.map((p) => {
        const a = p
          .dom("a[href]")
          .toArray()
          .find((el) =>
            /^(contact( us)?|help|support|faq|get help)$/i.test(
              p.dom(el).text().trim(),
            ),
          );
        if (!a) return "nowhere";
        return p.dom(a).closest("header").length
          ? "the header"
          : p.dom(a).closest("footer").length
            ? "the footer"
            : "the page body";
      });
      const places = new Set(where.filter((w) => w !== "nowhere"));
      if (!places.size) return na("No recognisable help link found");
      return places.size > 1
        ? warn(`The help link moves between ${[...places].join(" and ")}`)
        : pass(`The help link is always in ${[...places][0]}`);
    },
  },
  "contrast-color": {
    auto: "partial",
    left: "Check the resulting colour pairs in light and dark mode.",
    run: feature("css", /contrast-color\s*\(/, "contrast-color()"),
  },
  "css-state-selectors": {
    auto: "partial",
    left: "Reload each form: nothing should be red before anyone types.",
    run(ctx) {
      if (!hasForms(ctx)) return na("No text fields on the scanned pages");
      if (/:user-(in)?valid/.test(ctx.css))
        return pass(":user-invalid or :user-valid is in use");
      return /:invalid/.test(ctx.css)
        ? warn(
            "Styles use :invalid, which flags fields before anyone has typed",
          )
        : na("No CSS validation states in use");
    },
  },
  "data-tables": {
    auto: "partial",
    left: "Listen to a table with a screen reader.",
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
    auto: "partial",
    left: "Confirm the declared language is the one the content is written in.",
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
    left: "Tab through each template and judge how clear the indicator is.",
    needs: "browser",
    run(ctx) {
      const { stops } = ctx.browser.focus;
      if (!stops.length) return unknown("Nothing on the home page took focus");
      const invisible = stops.filter((s) => !s.visible && s.onScreen);
      return invisible.length
        ? fail(
            `${invisible.length} of the first ${stops.length} focus stops look the same focused and unfocused`,
            invisible.map((s) => s.html),
          )
        : pass(
            `All of the first ${stops.length} focus stops change when focused`,
          );
    },
  },
  "focus-not-obscured": {
    auto: "partial",
    left: "Repeat at 200% zoom, on a narrow screen, and with the cookie banner open.",
    needs: "browser",
    run(ctx) {
      const { stops } = ctx.browser.focus;
      const hidden = stops.filter((s) => s.obscured);
      return hidden.length
        ? fail(
            `${count(hidden.length, "focused control")} hidden behind fixed or sticky content`,
            hidden.map((s) => s.html),
          )
        : stops.length
          ? pass(`None of the first ${stops.length} focus stops is covered`)
          : unknown("Nothing on the home page took focus");
    },
  },
  "forced-colors": {
    auto: "partial",
    left: "Emulate forced-colors and look for lost boundaries.",
    run(ctx) {
      if (/forced-color-adjust\s*:\s*none/.test(ctx.css))
        return warn(
          "forced-color-adjust: none opts parts of the page out of the user's palette",
        );
      return /forced-colors\s*:\s*active/.test(ctx.css)
        ? pass("The CSS handles forced-colors")
        : manual("No forced-colors rules, which is fine if nothing disappears");
    },
  },
  "form-errors": {
    auto: "manual",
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
    auto: "partial",
    left: "Search with Ctrl+F for text inside a collapsed panel.",
    run(ctx) {
      if (ctx.pages.some((p) => p.dom('[hidden="until-found"]').length))
        return pass('hidden="until-found" is in use');
      return ctx.pages.some(
        (p) => p.dom("[aria-expanded][aria-controls]").length,
      )
        ? manual(
            "Collapsible content found; check that find-in-page reaches it",
          )
        : na("No collapsible content found");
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
    auto: "partial",
    left: "Open each overlay and check that focus cannot reach the page behind it.",
    run: (ctx) =>
      ctx.pages.some((p) => p.dom("[inert]").length) ||
      /\.inert\s*=|["']inert["']/.test(ctx.js)
        ? pass("inert is in use")
        : ctx.pages.some((p) => p.dom('[aria-modal="true"]').length)
          ? manual(
              "A modal was found without inert; check what focus can reach",
            )
          : na("No custom overlay found"),
  },
  "keyboard-navigation": {
    auto: "partial",
    left: "Use every menu, dialog and form without a mouse.",
    needs: "browser",
    run(ctx) {
      const { stops, trapped } = ctx.browser.focus;
      if (trapped)
        return fail("Tab does not move past one element", trapped.html);
      if (!stops.length)
        return fail("Nothing on the home page can be reached with Tab");
      const tabindex = perPage(ctx, (p) =>
        p
          .dom("[tabindex]")
          .toArray()
          .filter((el) => Number(el.attribs.tabindex) > 0)
          .map(
            (el) =>
              `tabindex="${el.attribs.tabindex}" on <${el.name}> overrides the natural order`,
          ),
      );
      const scroll = axe(["scrollable-region-focusable"])(ctx);
      if (scroll.result === "fail") return scroll;
      return verdict({
        concerns: tabindex,
        ok: `${count(stops.length, "focus stop")} followed, no trap`,
      });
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
      return verdict({ errors, ok: "No generic link text found" });
    },
  },
  "mobile-form-inputs": {
    auto: "partial",
    left: "Focus each field on a real phone and look at the keyboard.",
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
      const small = ctx.browser?.mobile?.smallInputs ?? [];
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
    auto: "partial",
    left: "Click handlers added from JavaScript are not visible here.",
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
      const fake = ctx.browser?.facts?.fakeControls ?? [];
      return verdict({
        concerns: concerns.length ? concerns : fake,
        ok: "No <div> or <span> posing as a control",
      });
    },
  },
  "reduced-motion": {
    auto: "partial",
    left: "Turn on reduced motion and watch each template, script-driven motion included.",
    run(ctx) {
      const moving = ctx.browser?.motion ?? [];
      if (moving.length)
        return fail(
          "Endless animations keep running with prefers-reduced-motion: reduce",
          moving,
        );
      // Unproven: the rule may be unused, so this is a prompt rather than a failure.
      const animates =
        /@keyframes\b|transition(-duration)?\s*:|animation\s*:/.test(ctx.css);
      if (!animates) return na("No CSS animation or transition found");
      return /prefers-reduced-motion/.test(ctx.css) ||
        /prefers-reduced-motion/.test(ctx.js)
        ? pass("Motion is conditional on prefers-reduced-motion")
        : /@keyframes\b/.test(ctx.css)
          ? warn(
              "CSS animations exist, but nothing checks prefers-reduced-motion",
            )
          : warn(
              "CSS transitions exist, but nothing checks prefers-reduced-motion",
            );
    },
  },
  "redundant-entry": {
    auto: "manual",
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
      const first = ctx.browser?.focus?.stops[0];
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
    auto: "partial",
    left: "Try the main controls one-handed on a phone.",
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
