const english =
  "The people who use this page want to know what it is for, and they have to be able to read it in the language that they expect. ".repeat(
    4,
  );
const js = (body) => ({
  headers: { "content-type": "text/javascript" },
  body,
});
const page = ({ lang = "en", head = "", css = "", body }) => ({
  headers: { "content-type": "text/html; charset=utf-8" },
  body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>A page about parts</title>${head}<style>${css}</style></head><body>${body}<script src="/app.js"></script></body></html>`,
});
const icon =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3Crect width='1' height='1'/%3E%3C/svg%3E\")";

export const working = () => ({
  "/": page({
    head: '<meta name="color-scheme" content="light dark">',
    css: `:root{color-scheme:light dark}
      .icon{display:inline-block;width:20px;height:20px;background:currentColor;mask:${icon}}
      @media (forced-colors:active){.icon{background:CanvasText}}
      input{border:1px solid #555}input:user-invalid{border-color:red}
      @media (prefers-reduced-motion:no-preference){.spin{animation:spin 1s linear infinite}}
      @keyframes spin{to{rotate:1turn}}
      dialog{transition:opacity .1s}
      .hero{padding:20px;background:linear-gradient(#000,#222);color:#fff}`,
    body: `<main><h1>Parts</h1><p>${english}</p>
      <h2 class="hero">On a gradient</h2>
      <p><a href="/two">Another page</a></p>
      <button id="open" aria-haspopup="dialog">Open settings</button>
      <dialog id="d" aria-label="Settings"><button id="close">Close</button><a href="/two">Go</a></dialog>
      <button popovertarget="p">Show tip</button><div id="p" popover>A tip</div>
      <button id="menu" aria-expanded="false" aria-controls="list">Menu</button><ul id="list" hidden><li><a href="/two">Two</a></li></ul>
      <details><summary>More</summary><p>Hidden text</p></details>
      <label>Email <input type="email" required></label> <button aria-label="Star"><span class="icon"></span></button><span class="spin">↻</span>
      <div id="banner">We use cookies. <button id="yes">Accept all</button> <button id="no">Reject all</button></div></main>`,
  }),
  "/two": page({ body: `<main><h1>Two</h1><p>${english}</p></main>` }),
  "/app.js": js(`
    const $ = (id) => document.getElementById(id);
    if ($("open")) {
      $("open").onclick = () => $("d").showModal();
      $("close").onclick = () => $("d").close();
      const menu = (open) => { $("list").hidden = !open; $("menu").setAttribute("aria-expanded", open); };
      $("menu").onclick = () => menu($("list").hidden);
      addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
      const done = (v) => { localStorage.choice = v; $("banner").hidden = true; };
      $("yes").onclick = () => { done("yes"); document.cookie = "_ga=1"; };
      $("no").onclick = () => done("no");
      if (localStorage.choice) $("banner").hidden = true;
    }
    navigator.serviceWorker.register("/sw.js");`),
  "/sw.js": js(`
    addEventListener("install", (e) => e.waitUntil(caches.open("a").then((c) => c.add("/")).then(() => skipWaiting())));
    addEventListener("activate", (e) => e.waitUntil(clients.claim()));
    addEventListener("fetch", (e) => { if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/"))); });`),
});

export const broken = (origin) => ({
  "/": page({
    lang: "nl",
    css: `.icon{display:inline-block;width:20px;height:20px;background:#111;mask:${icon}}
      input:invalid{border:3px solid red}
      .spin{display:inline-block;animation:spin 1s linear infinite}
      @keyframes spin{to{rotate:1turn}}
      @media (prefers-color-scheme:dark){body{background:#000;color:#fff}.dim{color:#333}}
      .hero{padding:20px;background:linear-gradient(#777,#999);color:#aaa}
      #bar{position:fixed;inset:auto 0 0;height:300px;background:#eee;color:#111}`,
    body: `<main><h1>Parts</h1><p class="dim">${english}</p>
      <h2 class="hero">On a gradient</h2>
      <p><a href="/two">Another page</a> <a href="/gone">Gone</a></p>
      <button id="open" aria-haspopup="dialog">Open settings</button>
      <div id="d" role="dialog" aria-modal="true" aria-label="Settings" hidden><button>Fine</button></div>
      <button id="menu" aria-expanded="false" aria-controls="list">Menu</button><ul id="list" hidden><li><a href="/two">Two</a></li></ul>
      <span id="fake" style="cursor:pointer">Not a button</span>
      <label>Email <input type="email" required></label> <button aria-label="Star"><span class="icon"></span></button><span class="spin">↻</span>
      <p>${english.repeat(4)}</p><p><a href="/two?a=1">Low one</a></p><p><a href="/two?a=2">Low two</a></p>
      <div id="bar">We use cookies. <button id="yes">Accept all</button></div></main>`,
  }),
  "/two": page({ body: `<main><h1>Two</h1><p>${english}</p></main>` }),
  "/alone": page({
    body: `<main><h1>Alone</h1><p>${english}</p><p><a href="/">Home</a> <a href="/two">Two</a></p></main>`,
  }),
  "/sitemap.xml": {
    headers: { "content-type": "application/xml" },
    body: `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["", "two", "alone"].map((p) => `<url><loc>${origin}/${p}</loc></url>`).join("")}</urlset>`,
  },
  "/app.js": js(`
    const $ = (id) => document.getElementById(id);
    if ($("open")) {
      $("open").onclick = () => { $("d").hidden = false; };
      $("menu").onmousedown = () => { $("list").hidden = false; $("menu").setAttribute("aria-expanded", "true"); };
      $("fake").addEventListener("click", () => {});
    }
    navigator.serviceWorker.register("/sw.js");`),
  "/sw.js": js(`addEventListener("fetch", () => {});`),
});
