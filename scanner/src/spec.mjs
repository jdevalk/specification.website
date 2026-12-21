// The specification is the scanner's input. Titles, status tiers, summaries and
// verification steps all come from src/content/spec — nothing is copied here, so
// promoting a topic from `recommended` to `required` changes scan results
// without touching a check.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const SPEC_DIR = fileURLToPath(
  new URL("../../src/content/spec/", import.meta.url),
);
export const SITE = "https://specification.website";

export async function loadTopics(dir = SPEC_DIR) {
  const files = (await readdir(dir, { recursive: true })).filter((f) =>
    /\.mdx?$/.test(f),
  );
  const topics = await Promise.all(
    files.map(async (file) => {
      const text = await readFile(join(dir, file), "utf8");
      const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
      if (!m) throw new Error(`${file}: missing front matter`);
      const data = parse(m[1]);
      if (data.draft) return null;
      const [category, name] = file.split(/[\\/]/);
      const slug = data.slug ?? name.replace(/\.mdx?$/, "");
      const verification = m[2]
        .match(/^## Verification\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1]
        .trim();
      return {
        slug,
        category: data.category ?? category,
        title: data.title,
        summary: data.summary,
        status: data.status ?? "recommended",
        order: data.order ?? 100,
        url: `${SITE}/spec/${data.category ?? category}/${slug}/`,
        verification: verification ?? null,
      };
    }),
  );
  return topics
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        a.order - b.order ||
        a.slug.localeCompare(b.slug),
    );
}
