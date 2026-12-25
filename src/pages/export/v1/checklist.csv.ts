import type { APIRoute } from "astro";
import { exportItems } from "~/lib/export";

// RFC 4180: a header line, CRLF line ends, every field quoted, quotes doubled.
// Lists become space-separated, which is safe for URLs and slugs. No byte order
// mark, because many parsers would read it as part of the first column name.
// Content-Type and CORS are set in public/_headers.
const COLUMNS = [
  "id",
  "title",
  "category",
  "status",
  "summary",
  "url",
  "markdown",
  "updated",
  "sources",
  "related",
];

const row = (fields: string[]) =>
  fields.map((field) => `"${field.replaceAll('"', '""')}"`).join(",") + "\r\n";

export const GET: APIRoute = async () => {
  const items = await exportItems();
  const rows = items.map((item) =>
    row([
      item.id,
      item.title,
      item.category,
      item.status,
      item.summary,
      item.url,
      item.markdown,
      item.updated ?? "",
      item.sources.map((s) => s.url).join(" "),
      item.related.join(" "),
    ]),
  );

  return new Response(row(COLUMNS) + rows.join(""), {
    headers: { "Content-Type": "text/csv; charset=utf-8; header=present" },
  });
};
