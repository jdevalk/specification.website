---
title: "Verifying crawlers and agents"
slug: verifying-crawlers
category: agent-readiness
summary: "A user-agent string is a claim anyone can make. Before a crawler gets special treatment, confirm it with the operator's published IP ranges, a reverse and forward DNS lookup, or a signature."
status: recommended
order: 41
appliesTo: [all]
relatedSlugs: [robots-for-ai-crawlers, web-bot-auth, robots-txt, maintenance-pages, monitoring-uptime]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Verify requests from Google crawlers and fetchers"
    url: "https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests"
    publisher: "Google Crawling Infrastructure"
  - title: "Overview of OpenAI Crawlers"
    url: "https://developers.openai.com/api/docs/bots"
    publisher: "OpenAI"
  - title: "Perplexity Crawlers"
    url: "https://docs.perplexity.ai/docs/resources/perplexity-crawlers"
    publisher: "Perplexity"
  - title: "Reverse DNS validation"
    url: "https://developers.cloudflare.com/bots/reference/bot-verification/reverse-dns-validation/"
    publisher: "Cloudflare"
---

## What it is

Verifying a crawler means checking that a request comes from the operator its `User-Agent` header names. The header alone proves nothing: "GPTBot" in your log means that something _said_ it was GPTBot.

There are three ways to check, and an operator usually supports one or two of them:

| Method                | What you check                                                                                       | Documented by                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Published IP ranges   | The address is in the operator's list for _that_ crawler                                             | Google, Bing, OpenAI, Anthropic, Perplexity              |
| Reverse + forward DNS | The address resolves to a hostname on the operator's domain, and that hostname resolves back to it   | Google, Bing                                       |
| Signature             | The request is signed with the operator's key ([Web Bot Auth](/spec/agent-readiness/web-bot-auth/)) | Emerging. Google signs only part of its agent traffic |

This is a different question from [robots.txt](/spec/agent-readiness/robots-for-ai-crawlers/). That file states your policy to crawlers that choose to read it. Verification tells you which requests the policy is really about.

## Why it matters

**You need proof to grant something, not to refuse it.** If a firewall rule lets "Googlebot" skip bot checks, rate limits or a paywall, any scraper gets the same by copying one header. Refusing a crawler by name needs no proof: whoever claims to be it can be turned away.

Skipping the check also spoils your numbers. A report of AI crawler traffic based on user-agents counts the imitators too.

## How to implement

**Use your provider's check if it has one.** Many CDNs, firewalls and hosts maintain a verified-bot signal. Base your rules on that instead of on the `User-Agent` text. The steps below are for when you build it yourself.

**Match the name and the address together.** Operators publish a separate list per crawler, because training, search and user-requested fetches are separate decisions. An address from OpenAI's `searchbot.json` with a `GPTBot` user-agent is not a match.

- OpenAI: [`gptbot.json`](https://openai.com/gptbot.json), [`searchbot.json`](https://openai.com/searchbot.json), [`chatgpt-user.json`](https://openai.com/chatgpt-user.json).
- Perplexity: [`perplexitybot.json`](https://www.perplexity.ai/perplexitybot.json), [`perplexity-user.json`](https://www.perplexity.ai/perplexity-user.json).
- Anthropic: [`bots.json`](https://claude.com/crawling/bots.json), one list for its crawlers.
- Google: several files, linked from its [verification page](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests).

**Refresh the lists on a schedule.** Addresses are added and dropped. If a download fails, keep the last good copy rather than an empty one.

**For DNS, do both lookups.** Whoever controls an IP address decides what its reverse record says, so a scraper can point its own address at a name ending in `googlebot.com`. Only the forward lookup, answered by the real owner of the domain, exposes that.

- Compare whole labels: `crawl.example.com` belongs to `example.com`, `badexample.com` does not.
- Use the hostname pattern the operator documents. Bing's crawler resolves to `search.msn.com`, for example.
- Cache the result per address, so that you do not add two DNS lookups to every request.

**Check the address that connected to you.** Behind a proxy, that is the one your own edge reports. An `X-Forwarded-For` value sent by the client is as easy to fake as the user-agent.

**Treat a failed check as "unknown", not "hostile".** Give it the same limits as any other visitor. Lists lag behind reality, and an agent working inside someone's own browser connects from that person's address, so there is nothing to verify.

This site serves every client the same content, so it has nothing to protect this way. It does record Cloudflare's verified-bot result next to the user-agent in its crawler statistics.

## Common mistakes

- **Allow-listing by user-agent only.** This is the rule scrapers look for.
- **Stopping after the reverse lookup.**
- **Allowing a whole cloud provider's range** because a crawler runs there. Everyone else renting servers from that provider gets in too.
- **Expecting every `robots.txt` name in your logs.** `Google-Extended` has no user-agent of its own: Google crawls with its existing ones and reads that name only as a preference.
- **Reading a verified identity as good intent.** It tells you who runs the crawler. Whether you want it is still your decision.

## Verification

- Check one address from your logs by hand. The second command must return the address you started with:

  ```sh
  host 66.249.66.1
  # … domain name pointer crawl-66-249-66-1.googlebot.com.
  host crawl-66-249-66-1.googlebot.com
  # … has address 66.249.66.1
  ```

- Send a crawler's user-agent from your own machine: `curl -A "GPTBot" https://example.com/`. It must not receive anything reserved for the real one. A `403` here is not a fault, and it does not show that the genuine crawler is blocked.
- To see how the genuine crawler fares, filter your logs to _verified_ requests and look at the status codes.
