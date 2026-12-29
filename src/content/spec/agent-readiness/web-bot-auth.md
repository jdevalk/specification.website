---
title: "Web Bot Auth — verifiable bot identity"
slug: web-bot-auth
category: agent-readiness
summary: "Web Bot Auth lets a bot prove who it is by signing each HTTP request with a key it controls. Sites can then allow or block specific bots without IP allow-lists, user-agent strings, or guesswork. Built on RFC 9421 HTTP Message Signatures."
status: optional
order: 45
appliesTo: [all]
relatedSlugs: [robots-for-ai-crawlers, content-signals, agent-readiness-overview, link-headers, well-known-overview, universal-commerce-protocol, agent-name-service]
updated: "2026-12-29T00:00:00.000Z"
sources:
  - title: "RFC 9421 — HTTP Message Signatures"
    url: "https://www.rfc-editor.org/rfc/rfc9421"
    publisher: "IETF"
  - title: "draft-ietf-webbotauth-httpsig-protocol — HTTP Message Signatures for automated traffic"
    url: "https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/"
    publisher: "IETF Web Bot Auth Working Group"
  - title: "Cloudflare — Web Bot Auth"
    url: "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/"
    publisher: "Cloudflare"
  - title: "Cloudflare — Forget IPs: using cryptography to verify bot and agent traffic"
    url: "https://blog.cloudflare.com/web-bot-auth/"
    publisher: "Cloudflare"
---

## What it is

Web Bot Auth is an emerging convention that lets a bot prove its identity cryptographically on every request, using the standard [HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421) mechanism from RFC 9421. Instead of guessing whether a request really comes from OpenAI's crawler by inspecting the user-agent string and looking up reverse DNS, the server reads a `Signature` header, fetches the bot's public key from a published key directory, and verifies the signature.

The work now has an IETF home. In September 2026 the [Web Bot Auth working group](https://datatracker.ietf.org/wg/webbotauth/about/) adopted [draft-ietf-webbotauth-httpsig-protocol](https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/) as its first working-group document, folding in the separate key-directory draft that used to sit alongside it. One document now covers the trust model, the signing rules, the `Signature-Agent` header used to discover a bot's keys, and the JWK Set that header points at — served, the draft asks IANA to register, from `/.well-known/http-message-signatures-directory`. Cloudflare ships verification at the network edge, and a growing list of major crawlers sign their traffic.

Working-group adoption is not publication. The draft is still a draft, its details can and will change before it becomes an RFC, and the well-known URI it names is requested rather than registered. What adoption does tell you is that the mechanism is no longer one vendor's proposal: it has a chartered group, chairs, and a deliverable date, so building against it is a bet on a process rather than on a company.

## Why it matters

- **User-agent strings lie.** Anyone can set `User-Agent: GPTBot/1.0`. Signed requests cannot be forged without the bot operator's private key.
- **IP allow-lists rot.** Crawler IP ranges change. A signature-based check survives infrastructure migrations on the bot's side.
- **Granular policy.** Once you can verify the caller, you can apply different rules — paywall bypass for partner agents, slower rate limits for low-trust crawlers — without bespoke detection.
- **Composable with [Content Signals](/spec/agent-readiness/content-signals/) and [robots.txt for AI crawlers](/spec/agent-readiness/robots-for-ai-crawlers/).** robots.txt declares the policy; Web Bot Auth proves the identity the policy is about to be applied to.

Treat it as `optional` for now. The draft is pre-RFC, the verifier ecosystem is small, and most sites will get the benefit transparently via their CDN before they touch any code. But the direction is clear: bot identity is moving from "trust the header" to "verify the signature".

## How to implement

**If you are running a site:**

- **Use a verifier that supports your signing profile.** Follow its documented identity result. If verification happens at a proxy, accept that result only over a trusted proxy-to-origin path; strip client-supplied copies of identity headers.
- **Combine, do not replace.** Web Bot Auth tells you who is calling. [robots.txt](/spec/seo/robots-txt/) and [Content Signals](/spec/agent-readiness/content-signals/) tell you what they may do with the response. Both layers are needed.
- **Keep authorisation separate.** A valid signature establishes a key/identifier association, not permission or good behaviour. Apply your own policy to verified identifiers and retain your existing defaults for unsigned traffic.

**If you operate a bot:**

- **Generate an asymmetric signing keypair.** The draft restricts you to algorithms in the RFC 9421 registry and rules out shared-secret HMAC outright — a symmetric key would have to be handed to every site that wants to verify, which defeats the point.
- **Publish the public key** as a JWK Set. Serve it at `https://bot.example/.well-known/http-message-signatures-directory` with media type `application/http-message-signatures-directory+json`. The draft also allows a JWK Set at any other HTTPS URL, but only the well-known URI ties the key to your domain.
- **Name that URL in `Signature-Agent`, in the form your verifier accepts.** The current draft and Cloudflare, one of the main verifiers, disagree; see [below](#the-signature-agent-header-has-two-forms).
- **Sign every request** with `Signature` and `Signature-Input` per RFC 9421, covering `@authority` or `@target-uri` and carrying the `created`, `expires`, `keyid`, and `tag` parameters. `tag` must be `web-bot-auth`, which is what lets a verifier tell this profile apart from other uses of message signatures on the same connection.
- **Rotate keys** without breaking verifiers: allow for cached directories and outstanding signatures when overlapping keys; remove compromised keys promptly.

### The Signature-Agent header has two forms

`Signature-Agent` tells the verifier where your keys are. Its format changed while the draft was being written, and a request in one form can fail at a verifier that expects the other.

**The current draft** ([revision 01, 29 October 2026](https://datatracker.ietf.org/doc/html/draft-ietf-webbotauth-httpsig-protocol-01#section-5.2.1)) uses a dictionary. The value is the full URL of the key set, which the verifier fetches as it stands and without following redirects. The label (`sig1` here) must match the one in `Signature` and `Signature-Input`, and the signature must cover that member:

```http
Signature-Agent: sig1="https://bot.example/.well-known/http-message-signatures-directory"
Signature-Input: sig1=("@authority" "signature-agent";key="sig1");created=…;expires=…;keyid="…";tag="web-bot-auth"
```

Revision 00 let you send only the origin, or add a `type` parameter such as `;type=jwks_uri`. Both are gone. A bare origin is now fetched as if it were the key set, and verifiers must ignore a member that carries parameters.

**[Cloudflare](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/)** still implements an earlier draft. As checked on 29 December 2026, it expects one quoted string holding the origin, and rejects both the dictionary form and the `key` parameter:

```http
Signature-Agent: "https://bot.example"
Signature-Input: sig1=("@authority" "signature-agent");created=…;expires=…;keyid="…";tag="web-bot-auth"
```

The draft lets verifiers keep accepting the string form, but tells signers to send the dictionary. Until verifiers catch up, choose the form by destination and check each verifier's documentation.

## Common mistakes

- Blocking unsigned traffic as a default. The standard is opt-in for bots; legitimate non-signing clients (including most browsers) will be locked out.
- Skipping `created` and `expires`, or accepting stale timestamps. Both are mandatory signature parameters in the draft; without a freshness window a captured signature replays forever.
- Copying a `Signature-Agent` example without checking which draft it follows. The request looks correct and fails verification.
- Verifying only the homepage. Bots fetch internal pages too; the policy has to apply site-wide.
- Assuming a signature authenticates `User-Agent`. It protects only the components it covers; the profile does not require that header to be signed.

## Verification

- Send an actually signed request using your signing client. Confirm the verifier reports the expected identifier, then change a covered component and confirm verification fails. Placeholder signature values cannot test success.
- For bot operators: feed your signed request into an RFC 9421 verifier and confirm the canonicalised signature base matches what your client constructed.
- Check your access logs for a verified-bot tag on traffic from signing crawlers (OpenAI, Anthropic, Perplexity, and others publish their key sets).
