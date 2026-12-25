---
title: "Autoplaying audio and video"
slug: autoplay-media
category: accessibility
summary: "Let visitors start audio and video. Give everyone a visible way to pause moving content and control automatic updates."
status: avoid
order: 126
appliesTo: [all]
relatedSlugs: [reduced-motion, captions-and-transcripts, permissions-policy, lazy-loading]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.4.2", "2.2.2"]
sources:
  - title: "WCAG 1.4.2 — Audio Control (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/audio-control.html"
    publisher: "W3C"
  - title: "WCAG 2.2.2 — Pause, Stop, Hide (Level A)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html"
    publisher: "W3C"
  - title: "HTML Standard — Media elements"
    url: "https://html.spec.whatwg.org/multipage/media.html#attr-media-autoplay"
    publisher: "WHATWG"
  - title: "MDN — Autoplay guide for media and Web Audio APIs"
    url: "https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay"
    publisher: "MDN"
---

## What it is

Autoplay is any sound or moving picture that starts without the visitor asking for it. Two WCAG criteria, both Level A, limit it:

- **1.4.2 Audio Control.** Sound that starts by itself and lasts more than 3 seconds needs a way to pause or stop it, or a volume control separate from that of the system. Telling people to mute their device does not count.
- **2.2.2 Pause, Stop, Hide.** Anything that moves, blinks or scrolls, starts by itself, lasts more than 5 seconds and sits next to other content needs a way to pause, stop or hide it. For automatic updates alongside other content, such as a live score, there is no 5-second allowance. Let people pause, stop or hide the updates, or choose how often they arrive. The exception for movement or updates essential to the activity does not apply to a promotional carousel.

Check the whole page, including adverts and embedded players. A single player that fails Audio Control can prevent someone from hearing a screen reader anywhere on the page.

### Browsers have not solved this

Browser settings and previous interactions affect what starts automatically. Test with autoplay allowed. Even muted video can distract a reader.

Nor does [reduced motion](/spec/accessibility/reduced-motion/) settle it. That setting helps the people who found it. The pause button is for everyone.

## Why it matters

A screen reader talks. If your page talks too, the user has to find the stop button by listening for it through the noise. Movement beside a text makes it hard, and for some people with attention disorders impossible, to read that text. Everyone else is on a train, in a meeting or paying for the data.

## How to implement

- **Let people start it.** Show a poster image and a play button. That meets both criteria at once.
- **If a video must play by itself, mute it and keep the controls:**

```html
<video src="/tour.mp4" poster="/tour.jpg" autoplay muted playsinline controls></video>
```

- **Give decorative background video a pause button.** Without the native controls you need one of your own: a real `<button>`, visible without hovering, near the start of the page. Better still, use a clip of under 5 seconds that does not loop, or a still image.
- **Use the `autoplay` attribute, not a script that calls `play()`.** The HTML Standard urges this so that users and browsers can override it. If you do have to call `play()`, handle the rejection and show a play button.
- **Stop carousels from advancing by themselves.** If one must, add a pause button. Pausing only while the pointer or the focus is on it does not meet 2.2.2.
- **Refuse it in embeds.** Leave `autoplay` out of the `allow` attribute, or switch it off for the whole page with the header [`Permissions-Policy: autoplay=()`](/spec/security/permissions-policy/).

This site has no audio, video or carousels, so nothing on it starts by itself.

## Common mistakes

- `autoplay muted loop` on a hero video with no control at all.
- A pause button that appears only on hover.
- Animated GIFs that run for longer than 5 seconds. They have no controls, so use a video instead.
- Starting the next video, with sound, when one ends.
- Playing sound after the visitor's first click because the browser now allows it.

## Verification

- Start with autoplay allowed. If sound continues beyond three seconds, pause it or reduce its volume to zero without changing the device volume.
- Pause a live feed and move focus elsewhere. Confirm it stays paused until you resume it, or test the update frequency control.
- Open the page in a private window with the sound on. Wait ten seconds. Then click somewhere neutral and wait again.
- For everything that still moves after 5 seconds, find the way to stop it. Do it with the keyboard only.
- Start a screen reader first and load the page. You should be able to hear it.
- Search the code for `autoplay` and `.play(`, including in embedded third-party players.
