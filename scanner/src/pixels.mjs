// Image work done in a blank page: the browser is the only decoder at hand that
// reads every format a site may use. Bytes go in as data, never as URLs.
import { trouble } from "./outcome.mjs";

const IMAGE_ACCEPT = "image/avif,image/webp,image/svg+xml,image/*,*/*;q=0.8";
export const imageRequest = { headers: { accept: IMAGE_ACCEPT } };

/** Image URLs a check should look at, without those that already have a modern source. */
export function imageSources(ctx) {
  const sources = new Set();
  for (const p of ctx.pages)
    for (const el of p.$("img[src]").toArray()) {
      const url = p.resolve(el.attribs.src);
      if (
        url?.startsWith("http") &&
        !p.$(el).closest("noscript").length &&
        !p
          .$(el)
          .closest("picture")
          .find("source[type*=avif],source[type*=webp]").length
      )
        sources.add(url);
    }
  return [...sources].slice(0, 8);
}

const HELPERS = () => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  };
  const canvasOf = (img, w, h, background) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (background) {
      g.fillStyle = background;
      g.fillRect(0, 0, w, h);
    }
    if (img) g.drawImage(img, 0, 0, w, h);
    return { c, g, data: () => g.getImageData(0, 0, w, h).data };
  };
  const channel = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (r, g, b) =>
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  window.scan = {
    /** Share of a 16×16 icon that stands out from a background. */
    async icon(src) {
      const img = await load(src);
      const seen = (background) => {
        const d = canvasOf(img, 16, 16, background).data();
        const e = canvasOf(null, 1, 1, background).data();
        const base = luminance(e[0], e[1], e[2]);
        let n = 0;
        for (let i = 0; i < d.length; i += 4)
          if (ratio(luminance(d[i], d[i + 1], d[i + 2]), base) > 1.5) n++;
        return n / 256;
      };
      return { light: seen("#ffffff"), dark: seen("#202124") };
    },
    /** A maskable icon has to fill its whole square. */
    async transparentCorners(src) {
      const d = canvasOf(await load(src), 64, 64).data();
      const alpha = (x, y) => d[(y * 64 + x) * 4 + 3];
      return [
        [1, 1],
        [62, 1],
        [1, 62],
        [62, 62],
      ].some(([x, y]) => alpha(x, y) < 250);
    },
    /** Size in bytes after re-encoding as WebP at the same dimensions. */
    async webp(src) {
      const img = await load(src);
      if (img.naturalWidth * img.naturalHeight > 40e6) return null;
      const { c } = canvasOf(img, img.naturalWidth, img.naturalHeight);
      const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.8));
      return blob?.type === "image/webp" ? blob.size : null;
    },
    /** Share of pixels on which the text colour has too little contrast. */
    async contrast(src, colour, needed) {
      const img = await load(src);
      const d = canvasOf(img, img.naturalWidth, img.naturalHeight).data();
      const ink = canvasOf(null, 1, 1, colour).data();
      const text = luminance(ink[0], ink[1], ink[2]);
      let low = 0;
      const all = d.length / 4;
      for (let i = 0; i < d.length; i += 4)
        if (ratio(luminance(d[i], d[i + 1], d[i + 2]), text) < needed) low++;
      return all ? low / all : null;
    },
    /** Share of pixels that differ between two screenshots. */
    async changed(a, b) {
      const [one, two] = await Promise.all([load(a), load(b)]);
      if (one.naturalWidth !== two.naturalWidth) return 1;
      const w = one.naturalWidth;
      const h = one.naturalHeight;
      const x = canvasOf(one, w, h).data();
      const y = canvasOf(two, w, h).data();
      let n = 0;
      for (let i = 0; i < x.length; i += 4)
        if (
          Math.abs(x[i] - y[i]) +
            Math.abs(x[i + 1] - y[i + 1]) +
            Math.abs(x[i + 2] - y[i + 2]) >
          30
        )
          n++;
      return n / (w * h);
    },
  };
};

export const dataUrl = (bytes, type = "image/png") =>
  `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

export async function openPixels(browser) {
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.evaluate(HELPERS);
  const run = (name, ...args) =>
    page
      .evaluate(([n, a]) => window.scan[n](...a), [name, args])
      .catch(() => null);
  return { run, close: () => context.close() };
}

export async function analyseImages(ctx, pixels) {
  const fetched = async (url, options) => {
    if (!URL.canParse(url) || !/^https?:/.test(url)) return null;
    const res = await ctx.http.follow(url, options);
    const type = (res.headers["content-type"] ?? "").split(";")[0];
    if (trouble(res) || !/^image\//.test(type) || res.truncated) return null;
    return { res, type, src: dataUrl(res.body, type) };
  };

  const icons = [];
  for (const { href } of ctx.home.rel("icon").slice(0, 4)) {
    const file = await fetched(href);
    const seen = file && (await pixels.run("icon", file.src));
    if (seen) icons.push({ url: href, svg: /svg/.test(file.type), ...seen });
  }

  const maskable = [];
  const manifest = ctx.home.rel("manifest")[0]?.href;
  if (manifest) {
    const res = await ctx.http.follow(manifest);
    let list = [];
    try {
      list = JSON.parse(res.text).icons;
    } catch {
      /* the manifest check reports this */
    }
    for (const icon of (Array.isArray(list) ? list : [])
      .filter((i) => /maskable/.test(i?.purpose ?? ""))
      .slice(0, 3)) {
      if (!URL.canParse(icon.src, res.url)) continue;
      const url = new URL(icon.src, res.url).href;
      const file = await fetched(url);
      const open = file && (await pixels.run("transparentCorners", file.src));
      if (open !== null) maskable.push({ url, transparent: open });
    }
  }

  const savings = [];
  for (const url of imageSources(ctx)) {
    const file = await fetched(url, imageRequest);
    if (!file || !/jpe?g|png|webp/.test(file.type)) continue;
    if (file.res.body.length < 30 * 1024) continue;
    const size = await pixels.run("webp", file.src);
    if (size) savings.push({ url, now: file.res.body.length, webp: size });
  }
  return { icons, maskable, savings };
}
