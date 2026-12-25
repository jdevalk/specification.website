import type { APIRoute } from "astro";
import { categories, site } from "~/lib/site";
import { EXPORT_VERSION, exportItems } from "~/lib/export";

// `updated` is the newest content change, not the build time, so the file only
// changes when the spec does. Content-Type and CORS are set in public/_headers.
export const GET: APIRoute = async () => {
  const items = await exportItems();
  const updated = items
    .map((item) => item.updated ?? "")
    .sort()
    .at(-1);

  return new Response(
    JSON.stringify(
      {
        version: EXPORT_VERSION,
        title: site.name,
        url: `${site.url}/checklist/`,
        license: "https://creativecommons.org/licenses/by/4.0/",
        updated: updated || null,
        count: items.length,
        categories: categories.map((c) => ({
          id: c.slug,
          title: c.title,
          summary: c.summary,
          url: `${site.url}/spec/${c.slug}/`,
        })),
        items,
      },
      null,
      2,
    ) + "\n",
    { headers: { "Content-Type": "application/json" } },
  );
};
