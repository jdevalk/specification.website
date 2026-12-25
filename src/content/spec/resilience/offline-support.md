---
title: "Offline support and service workers"
slug: offline-support
category: resilience
summary: "A service worker can serve a cached offline fallback page when the network fails, keeping the site usable on flaky connections and turning hard failures into graceful ones."
status: optional
order: 30
appliesTo: [all]
relatedSlugs: [pwa-manifest, error-pages, graceful-degradation]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "MDN — Using Service Workers"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers"
    publisher: "MDN"
  - title: "web.dev — Common techniques to build offline applications"
    url: "https://web.dev/articles/offline-cookbook"
    publisher: "web.dev"
  - title: "The service worker lifecycle"
    url: "https://web.dev/articles/service-worker-lifecycle"
    publisher: "web.dev"
  - title: "Removing buggy service workers"
    url: "https://developer.chrome.com/docs/workbox/remove-buggy-service-workers"
    publisher: "Chrome for Developers"
  - title: "W3C — Service Workers"
    url: "https://www.w3.org/TR/service-workers/"
    publisher: "W3C"
---

## What it is

A service worker is a JavaScript file that the browser runs in the background, separate from any page. It sits between the page and the network and can intercept requests, return cached responses, and respond when the network is unavailable. The minimum useful offline feature is a single cached fallback page that the worker serves when a navigation request fails.

A service worker is not an ordinary script. A normal `<script>` runs when the page loads and is gone on reload; a service worker installs once and keeps controlling later visits to the origin, mediating their requests, until the browser fetches and activates a replacement. That persistence is what makes offline support possible. It is also the catch: a bug in the worker is not fixed by deploying new HTML, because the browser keeps serving through the installed worker until a corrected one takes over. Ship a worker you can roll back.

## Why it matters

Connections drop. Mobile users walk into lifts and tunnels. Captive portals block traffic until the user logs in. Without a service worker, every one of these turns into the browser's generic "no internet" screen, with your brand nowhere in sight. A fallback page keeps the site present and gives users a clear message instead of a dead tab.

For content-heavy sites, caching previously visited pages lets users re-read articles offline. For applications, careful caching of shell HTML, CSS, and JavaScript turns the second visit into an instant load even on slow networks.

## How to implement

Register the worker once from the page:

```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}
```

The worker pre-caches a fallback page on install and serves it when a navigation request fails:

```js
// sw.js
const CACHE = 'v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE_URL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match(OFFLINE_URL)
      )
    );
  }
});
```

Pick a caching strategy per resource type:

- **Cache-first** for fonts, icons, and versioned static assets. Fast, no network round-trip, fine because the URL changes on update.
- **Network-first** for HTML pages and API responses. Fresh by default, with the cache as the fallback.
- **Stale-while-revalidate** for images and non-critical content. Serve cached, then update in the background.

Always include a version string in the cache name and clean up old caches on `activate`, as above, or you'll ship stale code on the next deploy.

### Updating a worker

The browser checks for a new worker when a visitor navigates to a page in its scope, and installs it if the file differs by even one byte. By default it does not use the HTTP cache for that check, so a long `max-age` on `sw.js` does not delay a release. Two rules follow:

- **Keep the worker at one URL.** A versioned name such as `sw-v2.js` can strand people: the old worker serves the old HTML, and the old HTML registers the old worker.
- **Use `skipWaiting()` knowingly.** Normally a new worker waits until every tab using the old one has closed. `skipWaiting()` ends that wait, so the new worker takes over pages that loaded with the old one. That is harmless for a worker that only serves an offline page, as above. If your worker also caches scripts and styles, an open page can ask for a file the new version no longer has.

### Removing a worker

Deleting `sw.js` does not remove the worker. When the file returns a `404`, the update fails and the installed worker stays in control. To remove it, deploy a replacement at the **same URL** that clears up and unregisters itself:

```js
// sw.js: replaces and removes the previous worker
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const page of await self.clients.matchAll({ type: 'window' })) {
      page.navigate(page.url);
    }
  })());
});
```

Remove the `register()` call from your pages in the same release, or they will install the worker again. The last step reloads open tabs, which discards anything typed into a form; leave it out if the old worker is merely unwanted and not broken. The script deletes every cache on the origin, so filter by name if another application shares it. Keep it deployed for as long as people with the old worker may return.

This site ships no service worker, so there is nothing here to update or remove.

## Common mistakes

- Caching the whole site indiscriminately and serving stale HTML for weeks.
- Forgetting to bump the cache version on deploy, so users never see new content.
- Registering the service worker before the page is interactive and blocking first paint.
- Caching responses with `Cache-Control: no-store` or authenticated API calls.
- No way to unregister a shipped worker. Because it outlives the deploy, write [the replacement that removes it](#removing-a-worker) before you launch, not after it misbehaves.
- Relying on a switch in the page, such as a `?sw=off` parameter. Only visitors who know about it are helped, and a broken worker may never load the page that reads it.

## Verification

- DevTools → **Application** → **Service Workers**: confirm the worker is active for the scope you want.
- DevTools → **Network**: tick "Offline" and reload. The fallback page should render.
- Lighthouse PWA audit reports the offline behaviour.
- In staging, install the worker, then deploy the removal script and reload. The Service Workers panel no longer lists it, and its caches are gone.
