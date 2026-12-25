import { getCollection } from "astro:content";
import { categories, site } from "~/lib/site";

// Bulk export of the spec, served as /export/v1/checklist.json and .csv.
//
// This is a public contract. Within v1 only add fields, and add CSV columns at
// the end. Renaming, removing or redefining one needs a /export/v2/ beside it.

export const EXPORT_VERSION = 1;

export interface ExportItem {
  /** Unique across the spec; unchanged if the page moves to another category. */
  id: string;
  title: string;
  category: string;
  status: string;
  summary: string;
  url: string;
  markdown: string;
  /** Date of the last content change, YYYY-MM-DD, or null. */
  updated: string | null;
  sources: { title: string; url: string; publisher: string | null }[];
  /** `id`s of related items. */
  related: string[];
}

/** Every published spec page, in checklist order. */
export async function exportItems(): Promise<ExportItem[]> {
  const entries = await getCollection("spec", ({ data }) => !data.draft);
  const slugOf = (e: (typeof entries)[number]) =>
    e.data.slug ?? e.id.split("/").pop()!;
  const published = new Set(entries.map(slugOf));

  return categories.flatMap((c) =>
    entries
      .filter((e) => e.data.category === c.slug)
      .sort(
        (a, b) =>
          a.data.order - b.data.order ||
          a.data.title.localeCompare(b.data.title),
      )
      .map((e) => {
        const slug = slugOf(e);
        return {
          id: slug,
          title: e.data.title,
          category: c.slug,
          status: e.data.status,
          summary: e.data.summary.trim(),
          url: `${site.url}/spec/${c.slug}/${slug}/`,
          markdown: `${site.url}/spec/${c.slug}/${slug}.md`,
          updated: e.data.updated?.slice(0, 10) ?? null,
          sources: e.data.sources.map((s) => ({
            title: s.title,
            url: s.url,
            publisher: s.publisher ?? null,
          })),
          related: e.data.relatedSlugs.filter((s) => published.has(s)),
        };
      }),
  );
}
