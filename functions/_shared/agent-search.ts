import { rankPages, tokenise } from "../../mcp/src/search";
import type { Page } from "../../mcp/src/types";

type IndexedPage = Pick<
  Page,
  "title" | "slug" | "summary" | "body" | "order" | "url" | "mdUrl" | "status"
>;

// Keep only plain data from this deployment, never an in-flight request or a query.
let pages: IndexedPage[] | undefined;

export async function agentSearch(
  request: Request,
  assets: Fetcher,
): Promise<Response> {
  const headers = {
    "Content-Type": "text/markdown; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    Allow: "GET, HEAD, OPTIONS",
    Link: '</spec/agent-readiness/search-for-agents/>; rel="service-doc"',
  };
  const reply = (status: number, text: string) =>
    new Response(request.method === "HEAD" ? null : text + "\n", {
      status,
      headers,
    });

  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (request.method !== "GET" && request.method !== "HEAD")
    return reply(405, "Use GET with a q parameter.");

  const url = new URL(request.url);
  const values = url.searchParams.getAll("q");
  if (!values.length)
    return reply(
      200,
      "Search the public specification with a q parameter. [Example](https://specification.website/.well-known/search?q=llms.txt) · [Documentation](https://specification.website/spec/agent-readiness/search-for-agents/)",
    );
  const query = values[0]?.trim();
  if (
    values.length !== 1 ||
    !query ||
    query.length > 200 ||
    tokenise(query).length > 12
  )
    return reply(
      400,
      "Supply one q parameter with up to 12 keywords and up to 200 characters.",
    );

  if (!pages) {
    try {
      const index = await assets.fetch(
        new URL("/agent-search-index.json", url).href,
      );
      if (!index.ok) throw new Error("Missing search index");
      const data = await index.json<IndexedPage[]>();
      if (!Array.isArray(data) || !data.length)
        throw new Error("Empty search index");
      pages = data;
    } catch {
      return reply(
        503,
        "Search is temporarily unavailable. See [the index](https://specification.website/llms.txt).",
      );
    }
  }

  // Never interpolate user input into the Markdown response.
  const results = rankPages(pages, query, 5);
  if (!results.length)
    return reply(200, "No spec pages matched. Try a different keyword.");
  const lines = ["# The Website Specification", ""];
  for (const { page, score, matches } of results) {
    const title = page.title.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    lines.push(
      `## [${title}](${page.url})`,
      "",
      `${page.status} · score ${score} · [Markdown](${new URL(page.mdUrl, page.url).href})`,
      "",
      page.summary,
      "",
    );
    // A clipped source passage may contain half a Markdown link or code fence.
    // Indent it as literal text so it cannot change the structure of the results.
    if (matches.length) lines.push(`    ${matches[0].snippet}`, "");
  }
  return reply(200, lines.join("\n"));
}
