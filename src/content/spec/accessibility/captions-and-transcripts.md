---
title: "Captions and transcripts"
slug: captions-and-transcripts
category: accessibility
summary: "Video needs synchronised captions, audio-only content needs a transcript, and visuals that carry meaning need audio description. Auto-captions alone are not enough."
status: required
order: 135
appliesTo: [all]
relatedSlugs: [image-alt-text, semantic-html, reduced-motion]
updated: "2026-12-25T00:00:00.000Z"
wcag:
  covers: ["1.2.1", "1.2.2", "1.2.3", "1.2.4", "1.2.5"]
sources:
  - title: "WCAG 1.2.2 — Captions (Prerecorded) Level A"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/captions-prerecorded.html"
    publisher: "W3C"
  - title: "WCAG 1.2.3 — Audio Description or Media Alternative (Prerecorded) Level A"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/audio-description-or-media-alternative-prerecorded.html"
    publisher: "W3C"
  - title: "WCAG 1.2.4 — Captions (Live) (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/captions-live.html"
    publisher: "W3C"
  - title: "WCAG 1.2.5 — Audio Description (Prerecorded) (Level AA)"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/audio-description-prerecorded.html"
    publisher: "W3C"
  - title: "H96: Using the track element to provide audio descriptions"
    url: "https://www.w3.org/WAI/WCAG22/Techniques/html/H96"
    publisher: "W3C"
  - title: "WCAG 1.2.1 — Audio-only and Video-only (Prerecorded) Level A"
    url: "https://www.w3.org/WAI/WCAG22/Understanding/audio-only-and-video-only-prerecorded.html"
    publisher: "W3C"
  - title: "MDN — <track>: The Embed Text Track element"
    url: "https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/track"
    publisher: "MDN"
  - title: "WP Accessibility — Accessible media"
    url: "https://wpaccessibility.org/"
    publisher: "WP Accessibility"
  - title: "Media Accessibility User Requirements"
    url: "https://www.w3.org/TR/media-accessibility-reqs/"
    publisher: "W3C"
---

## What it is

Choose the alternative that conveys what people would miss if they could not see the picture or hear the sound. For a webcast, a podcast or a recorded talk, check these four things.

- **Captions** for recorded video with sound (WCAG 1.2.2, Level A).
- **Live captions** for live video with sound (WCAG 1.2.4, Level AA). This covers broadcasts such as webcasts, not two-way video calls.
- **A transcript** for prerecorded audio-only content such as podcasts (WCAG 1.2.1, Level A).
- **Audio description** for recorded video when the visuals carry meaning the soundtrack does not: a voice that says what is on screen, placed in the pauses in the dialogue. At Level A a full text alternative will do instead (WCAG 1.2.3). At Level AA it will not (WCAG 1.2.5).

Captions are not the same as subtitles. Subtitles translate dialogue for hearing viewers. Captions are written for deaf and hard-of-hearing viewers and include speaker identification, laughter, music cues, and other non-speech sound.

## Why it matters

Without captions and transcripts, a video or podcast simply does not exist for a large part of the audience. Deaf and hard-of-hearing users need captions. Blind users need either a soundtrack that already describes the visuals, or a separate audio description track. People in noisy or quiet environments, second-language speakers, and search engines all benefit from the same text layer.

At Level AA, check both the live broadcast and the recording. A captioned live event can still need audio description when you publish the replay.

## How to implement

For self-hosted video, attach a WebVTT caption file using the HTML5 `<track>` element with `kind="captions"`:

```html
<video controls>
  <source src="/media/intro.mp4" type="video/mp4" />
  <track
    kind="captions"
    src="/media/intro.en.vtt"
    srclang="en"
    label="English"
    default
  />
</video>
```

A WebVTT file is a plain `.vtt` text file starting with `WEBVTT`, followed by cue blocks:

```
WEBVTT

00:00:01.000 --> 00:00:04.500
[upbeat music]

00:00:04.600 --> 00:00:07.000
ANNA: Welcome to the show.
```

For audio-only content, publish a full transcript on the same page as the player — not behind a download link.

If visuals carry meaning the dialogue does not (an unspoken demo, a chart, on-screen text), describe them out loud:

- **Say it in the script.** A presenter who reads out the figures on the slide needs no separate description. This has to be planned before recording.
- **Mix a description into the soundtrack**, in the pauses between the dialogue.
- **Offer a second, described version** of the video, linked next to the player.

**A `kind="descriptions"` track does not do this for you.** It supplies timed text. Verify that the player actually speaks the cues at the right moment. Otherwise provide a described soundtrack or a separate described version.

For a live stream, arrange captions before the event: a human captioner or a captioning service whose output you have checked.

For embedded video on YouTube or Vimeo, the responsibility still sits with you as the publisher: upload a corrected caption file, do not rely on auto-captions.

**Open captions** are burned into the video frame and always visible. **Closed captions** can be toggled. Closed is preferred — users can resize, restyle, and translate them.

## Common mistakes

- Shipping YouTube auto-captions unedited. Check names, punctuation, timing and meaningful sounds before publishing.
- Treating subtitles as captions: dialogue only, no speaker labels, no sound effects.
- Putting the transcript on a separate page that is hard to find.
- Shipping a `kind="descriptions"` track in a plain `<video>` and counting it as audio description. The cues may never be spoken.
- Offering only a text description of the visuals and claiming Level AA.
- Forgetting audio description on tutorial or demo videos where the screen carries the message.
- Setting `kind="subtitles"` when you mean `kind="captions"`.

## Verification

- Join a live rehearsal as a viewer. Turn on captions and mute the audio. Check that the captions identify speakers, include meaningful sounds and keep up with the broadcast.
- Play the video with the sound off. Can you follow it from the captions alone?
- Play it with the screen off. Can you follow it from the soundtrack alone? If not, you need audio description.
- Validate the `.vtt` file at a WebVTT validator and confirm cues sync within 100 ms of speech.
- Run an automated accessibility scan (axe, Lighthouse) and confirm media elements have a `<track>` child.
- Test with a screen reader on the player page and confirm the transcript is reachable in the reading order.
