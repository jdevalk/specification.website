// Run after Astro builds. Keep this v1 contract identical on both spec sites.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (ext) =>
  readFileSync(
    new URL(`../dist/export/v1/checklist.${ext}`, import.meta.url),
    "utf8",
  );
const data = JSON.parse(read("json"));
const columns = [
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
const quote = (s) => '"' + s.replaceAll('"', '""') + '"';
const rows = [columns];
const ids = new Set(data.items.map((item) => item.id));
const categories = new Set(data.categories.map((c) => c.id));
assert.equal(data.version, 1);
assert.ok(data.count > 0);
assert.equal(data.count, data.items.length);
assert.equal(ids.size, data.count, "Duplicate topic slug");
assert.equal(
  data.updated,
  data.items
    .map((i) => i.updated)
    .filter(Boolean)
    .sort()
    .at(-1) ?? null,
);
for (const item of data.items) {
  assert.ok(categories.has(item.category));
  assert.ok(
    item.related.every((id) => ids.has(id)),
    item.id,
  );
  const url = new URL(`/spec/${item.category}/${item.id}/`, data.url).href;
  assert.equal(item.url, url);
  assert.equal(item.markdown, url.slice(0, -1) + ".md");
  if (item.updated !== null) assert.match(item.updated, /^\d{4}-\d{2}-\d{2}$/);
  const flat = {
    ...item,
    updated: item.updated ?? "",
    sources: item.sources.map((s) => s.url).join(" "),
    related: item.related.join(" "),
  };
  rows.push(columns.map((key) => flat[key]));
}
const expected = rows.map((row) => row.map(quote).join(",") + "\r\n").join("");
assert.ok(
  read("csv") === expected,
  "CSV must match the v1 JSON items in checklist order",
);
console.log(`Verified ${data.count} checklist items in JSON and CSV`);
