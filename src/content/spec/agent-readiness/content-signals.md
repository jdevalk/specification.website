---
title: "Content Signals in robots.txt"
slug: content-signals
category: agent-readiness
summary: "Add Content-Signal directives to robots.txt to declare whether AI crawlers may search, ingest, or train on your content. A policy published by Cloudflare that some validators already check. The IETF is standardising a different vocabulary."
status: optional
order: 42
appliesTo: [all]
relatedSlugs: [robots-for-ai-crawlers, robots-txt, tdmrep, agent-readiness-overview, web-bot-auth]
updated: "2026-12-29T00:00:00.000Z"
sources:
  - title: "IETF AI Preferences WG (aipref) — drafts"
    url: "https://datatracker.ietf.org/wg/aipref/documents/"
    publisher: "IETF"
  - title: "Giving users choice with Cloudflare's new Content Signals Policy"
    url: "https://blog.cloudflare.com/content-signals-policy/"
    publisher: "Cloudflare"
  - title: "Is It Agent Ready? — Content Signals check"
    url: "https://isitagentready.com/"
    publisher: "Is It Agent Ready?"
  - title: "RFC 9309 — Robots Exclusion Protocol"
    url: "https://www.rfc-editor.org/rfc/rfc9309"
    publisher: "IETF"
  - title: "Content Signals"
    url: "https://contentsignals.org/"
    publisher: "Cloudflare"
---

## What it is

Content Signals is a proposed extension to `robots.txt` that adds new directives expressing how a site wants its content treated downstream — specifically by AI systems. The directives live in normal `robots.txt` groups and declare boolean preferences such as "you may use this for search" or "you may not train on this".

```
User-agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=no
```

The three values validators read today:

- **`search`** — whether the content may be indexed by search engines.
- **`ai-input`** — whether the content may be fetched as live input to an AI system (retrieval-augmented generation, summarisation at query time).
- **`ai-train`** — whether the content may be included in a training corpus.

Each takes `yes` or `no`. Multiple values are comma-separated on a single `Content-Signal:` line.

## Status of the proposal

This is **not yet a settled standard**. The work is split across two efforts:

- The **IETF AI Preferences working group ([aipref](https://datatracker.ietf.org/wg/aipref/documents/))** is defining both the vocabulary and the mechanism that attaches it to content.
- **Cloudflare** published the [Content Signals Policy](https://blog.cloudflare.com/content-signals-policy/) in September 2025, under a CC0 licence so that anyone can use it. The `Content-Signal` directive and its three values come from there.

Both IETF documents are currently active. [draft-ietf-aipref-vocab](https://datatracker.ietf.org/doc/draft-ietf-aipref-vocab/) reached revision 09 on 14 December 2026; [draft-ietf-aipref-attach](https://datatracker.ietf.org/doc/draft-ietf-aipref-attach/), which defines how a preference binds to content over HTTP, lapsed in mid-2026 and was reposted as revision 05 on 19 August 2026. Neither has been handed to the IESG, so neither is near publication as an RFC.

The part worth knowing is that **the IETF vocabulary does not use the names you put in `robots.txt`.** The draft labels its three usage categories `train-ai`, `ai-use` and `search`; the directive that validators and Cloudflare's policy actually use spells the first two `ai-train` and `ai-input`. So the line you can deploy today rests on Cloudflare's policy and on validator convention, and the two vocabularies will have to converge before an RFC lands.

**The meanings differ too, not only the names.** Revision 09 takes "user-chosen input" out of `ai-use`: when a person uploads a page to an assistant, or points it at a specific URL, the preference does not apply. The draft is also explicit that preferences say nothing about how content is obtained, which stays the job of `Disallow`. So under the IETF definition, a "no" to AI use would cover an assistant that picks your page to ground an answer, but not one whose user pasted in the link.

That is not a reason to avoid it, but it is a concrete reason to expect the syntax to move. Treat Content Signals as recommended-to-experiment-with, not as a finalised standard. The directive will be ignored by every crawler that does not yet parse it — which today is most of them.

**The provider commitments announced in October 2026 are not for this directive.** On 30 October, [Google](https://developers.google.com/search/blog/2026/10/ai-training-control) and [Microsoft](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/) announced support for a different mechanism: a `User-agent: __usage_ai-training` group, which expresses a training preference using only existing `robots.txt` syntax. It covers training alone and says nothing about search or AI input, which `Content-Signal` does. See [the shared training preference](/spec/agent-readiness/robots-for-ai-crawlers/#a-shared-training-preference) for how it works.

## Why it matters

- **A declarative opt-in / opt-out at the right layer.** Existing `User-agent: GPTBot / Disallow:` directives are coarse — they block a specific bot from fetching anything. Content Signals separates *what* the bot may do from *who* the bot is.
- **Validators already check for it.** [isitagentready.com](https://isitagentready.com/) explicitly looks for `Content-Signal:` lines in `robots.txt`. Sites that want a clean agent-readiness scorecard should add them.
- **It expresses more than training.** A single line separates search, AI input and AI training, which no shared mechanism with announced provider support does yet.

## How to implement

**Per-group, in `robots.txt`.** Place the `Content-Signal:` line inside the same group as `User-agent:` and `Allow:` / `Disallow:`.

```
User-agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=yes
```

The example above says: "any crawler may use this content for search, for AI input, and for AI training." That is the right declaration for a public spec that wants to be readable.

**Different signals per crawler if your policy varies.** Use a targeted group:

```
User-agent: GPTBot
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=no

User-agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=yes
```

**Pair with crawler-specific blocks where the answer is "no".** Content Signals is a hint; many crawlers still only obey `Disallow:`. A `Content-Signal: ai-train=no` paired with `User-agent: GPTBot \n Disallow: /` is stronger than either alone.

**Don't treat it as legal force.** It is a declaration. Compliance is voluntary, and the legal status of "you used my content for training despite my Content-Signal" is still developing.

## Common mistakes

- Spelling: `Content-Signal:` (singular). Not `Content-Signals:`.
- Putting the directive outside a group (no preceding `User-agent:` line). Some parsers will silently ignore it.
- Conflicting with `Disallow:`. If you `Disallow: /` for a bot, that bot was never going to fetch the page to read your `Content-Signal:`. They contradict; pick one.
- Inventing values beyond `yes` / `no`. The vocabulary is small on purpose.
- Writing the IETF draft's labels (`train-ai`, `ai-use`) in a `Content-Signal` directive. Nothing reads those; the deployed directive uses `ai-train` and `ai-input`.
- Treating it as a substitute for `Disallow:`. It is complementary.
- Assuming Google's or Microsoft's announced training-preference support means they read `ai-train=no`. Those announcements cover the `__usage_ai-training` token, so a site that wants to reach them needs that group.

## Verification

- `curl -s https://example.com/robots.txt | grep -i content-signal` lists every directive.
- [Is It Agent Ready?](https://isitagentready.com/) flips `botAccessControl.contentSignals` to `pass`.
- Track the [IETF aipref WG](https://datatracker.ietf.org/wg/aipref/documents/) for the final published vocabulary — names may yet shift before the RFC is published.
