import type { APIRoute } from "astro";
import { webmcpManifest } from "~/lib/webmcp";

// Full text for Pages search. Keep the much smaller browser manifest body-free.
export const GET: APIRoute = async () =>
  Response.json((await webmcpManifest(true)).pages, {
    headers: { "X-Robots-Tag": "noindex" },
  });
