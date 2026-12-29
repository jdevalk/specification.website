---
title: "Agent readiness"
slug: agent-readiness-overview
category: agent-readiness
summary: "Agent readiness is the set of choices that make a site legible to AI agents and LLMs: stable URLs, structured data, clean semantics, robots controls, and machine-readable endpoints."
status: recommended
order: 10
appliesTo: [all]
relatedSlugs: [llms-txt, markdown-source-endpoints, robots-for-ai-crawlers, tdmrep, stable-urls, structured-data-for-agents, machine-readable-formats, agent-skills-discovery, mcp-and-tool-discovery, a2a-agent-cards, web-bot-auth, webmcp, nlweb, server-side-rendering, agentic-resource-discovery, auth-md, universal-commerce-protocol, agentic-commerce-protocol, search-for-agents]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Google's Guide to Optimizing for Generative AI Features on Google Search"
    url: "https://developers.google.com/search/docs/fundamentals/ai-optimization-guide"
    publisher: "Google Search Central"
  - title: "Build agent-friendly websites"
    url: "https://web.dev/articles/ai-agent-site-ux"
    publisher: "web.dev"
  - title: "Lighthouse agentic browsing scoring"
    url: "https://developer.chrome.com/docs/lighthouse/agentic-browsing/scoring"
    publisher: "Chrome for Developers"
  - title: "Is Your Site Agent-Ready?"
    url: "https://isitagentready.com/"
    publisher: "Cloudflare"
---

## What it is

Agent readiness is a loose term for the choices that let software read and use your website on somebody's behalf. No single standard defines it. Most of it is ordinary good web practice, and the rest is a set of new conventions that few agents use yet.

**You do not need special files to appear in AI answers.** That is the usual assumption, and it leads people to start with `llms.txt`. Google says its Search, AI features included, [ignores `llms.txt`](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) and similar files. They do no harm there, and other tools may read them. What every agent needs is a page it can fetch and understand.

Two kinds of agent matter here, and they need different things:

- **Fetchers and crawlers** download a page and take the text out of it. Many never run your JavaScript.
- **Browser agents** open the page in a real browser, then click and type for the user. They work from the HTML, from screenshots and from the accessibility tree, which is the same structure a screen reader uses.

## Why it matters

If your content only appears after a script has run, a fetcher sees an empty page. If a button is a styled `<div>`, a browser agent may not know it can be pressed. In both cases the user hears that your site could not help them.

## How to implement

Start with the first list. It helps every agent, and it helps people too. Pick from the second list only when you have a reason.

### Works today

- [Server-side rendering](/spec/seo/server-side-rendering/), so the content is in the HTML you send.
- [Stable URLs](/spec/agent-readiness/stable-urls/), so links and quoted answers keep working.
- [Semantic HTML](/spec/accessibility/semantic-html/), [native buttons and links](/spec/accessibility/native-interactive-elements/) and [form labels](/spec/accessibility/form-labels/), so an agent can tell what each control does.
- A layout that does not jump while the page loads. See [Core Web Vitals](/spec/performance/core-web-vitals/).
- [Structured data](/spec/agent-readiness/structured-data-for-agents/) for facts such as prices, dates and authors. Google does not require it for AI answers.
- [A robots.txt that says what AI crawlers may do](/spec/agent-readiness/robots-for-ai-crawlers/).

### Emerging, for a specific need

- **People use your content through developer tools or chat clients:** [`/llms.txt`](/spec/agent-readiness/llms-txt/) and [Markdown versions of pages](/spec/agent-readiness/markdown-source-endpoints/).
- **Agents need to look something up in a large site:** [search over HTTP](/spec/agent-readiness/search-for-agents/).
- **Agents need to do something, such as book or file a request:** an [MCP server](/spec/agent-readiness/mcp-and-tool-discovery/), or [WebMCP](/spec/agent-readiness/webmcp/) for tools inside the page.
- **Agents need to find those services:** [Agentic Resource Discovery](/spec/agent-readiness/agentic-resource-discovery/).

This site ships most of the second list, because it is a worked example and developers read it with these tools. That is not a reason for a restaurant to do the same.

## Common mistakes

- Starting with `llms.txt` or an MCP server while the main content still depends on JavaScript.
- Treating agent readiness as separate from accessibility and SEO. Most of the work is the same.
- Chasing a checker's score. Many checks cover new conventions your site may have no use for.
- Rewriting pages for the model. Google says this is not needed.
- Blocking every AI crawler by default, then wondering why assistants never mention you.

## Verification

- Fetch a key page with `curl` and confirm the main content is in the response.
- Complete your most important task with the keyboard and a screen reader. A browser agent depends on much of the same information.
- Run Lighthouse's Agentic Browsing category. It reports how many checks pass and gives no score out of 100. Chrome marks it as experimental, and one check looks for `llms.txt`.
- Scan the site with [isitagentready.com](https://isitagentready.com/), run by Cloudflare. It mostly tests for emerging standards, so read each failure as a question and not as a fault.
