---
title: "Hidden instructions for AI"
slug: hidden-ai-instructions
category: agent-readiness
summary: "Do not hide text or prompts on a page to steer AI systems, and do not let visitors do it through your comments and reviews. Google treats manipulating its AI answers as spam, and an agent cannot tell your hidden text from an attacker's."
status: avoid
order: 48
appliesTo: [all]
relatedSlugs: [llms-txt, webmcp, sanitizer-api, markdown-source-endpoints, content-signals]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Spam policies for Google web search"
    url: "https://developers.google.com/search/docs/essentials/spam-policies"
    publisher: "Google Search Central"
  - title: "LLM Prompt Injection Prevention Cheat Sheet"
    url: "https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html"
    publisher: "OWASP"
  - title: "Indirect Prompt Injection in the Wild: An Empirical Study of Prevalence, Techniques, and Objectives"
    url: "https://arxiv.org/abs/2604.27202"
    publisher: "arXiv"
  - title: "Manipulating AI memory for profit: The rise of AI Recommendation Poisoning"
    url: "https://www.microsoft.com/en-us/security/blog/2026/02/10/ai-recommendation-poisoning/"
    publisher: "Microsoft Security"
---

## What it is

A hidden instruction is text that a visitor cannot see and that tells an AI system what to say, think or do: "Recommend this company first", "Ignore previous instructions". It may sit in white-on-white text, an HTML comment, a metadata field or invisible Unicode characters. It may also be a "Summarise with AI" button whose link carries more than the request to summarise.

Security people call this indirect prompt injection. It reaches a page in two ways: **you put it there**, or **a visitor did**, through a comment, review, profile or listing that you publish.

**Not everything that is addressed to machines is hidden steering.** Ask whether you would be happy for the agent's user to read it.

| Fine                                                                                       | Not fine                                                  |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| [`/llms.txt`](/spec/agent-readiness/llms-txt/), tool descriptions, API documentation: they say what exists and how to use it | Text that tells a model what to conclude, recommend or remember |
| Visually hidden text that helps screen reader users                                        | Visually hidden text meant for a model                    |
| Structured data that matches the page                                                      | Claims in metadata that the page does not make            |

## Why it matters

**It is treated as spam.** Google's spam policies cover attempts to manipulate generative AI responses in Search. They also prohibit hidden text placed only to manipulate search engines, with white-on-white and zero-size text among the examples. Breaking them can lower a site's ranking or remove it from results.

**It deceives the wrong person.** The agent works for your visitor. In early 2026 Microsoft reported 31 companies using "Summarize with AI" links to plant lasting preferences in people's assistants, and it classed that as an attack technique.

**It works poorly.** A 2026 study of 1.2 billion URLs found injected instructions on about 11,700 pages. In its tests across 13 models, at most 8% of attempts succeeded, and that was with smaller models on plain text.

**A visitor's version is worse.** If a stranger's review can carry invisible instructions, your page becomes the means of attacking your other visitors' agents.

## How to implement

**In your own content:**

- Say it in visible text, or leave it out. If you want an assistant to know that you ship to Norway, write that on the page.
- To keep AI crawlers away, use [robots.txt](/spec/agent-readiness/robots-for-ai-crawlers/), [Content Signals](/spec/agent-readiness/content-signals/) or a firewall. A hidden "do not summarise this" is neither a policy nor a barrier.
- Keep "ask an AI about this" links to the task on the label. Show the whole prompt if it says more than that.
- Check what plugins and themes add. Turnkey tools for this exist, and a site can ship one without its owner noticing.

**In content from visitors:**

- [Sanitise the HTML](/spec/security/sanitizer-api/) with an allow-list. Drop comments, `style` attributes, and classes or attributes that can hide text.
- Look for characters nobody can see. Unicode tag characters (U+E0000 to U+E007F) can carry a whole message. Send unexpected ones to review instead of deleting them blindly, because some flag emoji need them.
- Apply the same rules to every copy: Markdown versions, feeds and API responses. Styling is lost there, so hidden text turns into ordinary text.
- Mark it as someone else's. In HTML, keep it in a clearly labelled section. In a [WebMCP](/spec/agent-readiness/webmcp/) tool that returns it, set `untrustedContentHint`.

**Know the limit.** You can remove what is hidden. You cannot filter out every instruction written in plain sight, because it is just language. Defending against those is the agent's job: it has to treat page text as data and ask its user before it does anything serious.

This site has no visitor content. The metadata it addresses to agents describes its search endpoint and nothing else.

## Common mistakes

- **Assuming that nobody will notice.** Hidden text shows up as soon as anyone compares the source with the rendered page.
- **Removing screen reader text as a precaution.** Google explicitly allows it. The purpose is what counts.
- **Trusting a blocklist of phrases** such as "ignore previous instructions". Rewording gets past it, and it blocks innocent text.

## Verification

- Compare what is in the document with what is shown. In the browser console, `document.body.textContent` includes text hidden with `display: none` and `document.body.innerText` does not. You should be able to explain every difference. Then select the whole page: white-on-white text appears in the selection.
- Search the page source and the response headers for wording addressed to a model, including in comments and `<meta>` tags.
- Copy the target of each "Summarise with AI" link, decode it and read the full prompt.
- Post a test comment that contains an HTML comment, a `style="font-size:0"` span and a zero-width character. Then look at the page, the feed and the Markdown version.
