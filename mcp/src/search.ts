// Shared by the MCP Worker and the Pages Markdown search endpoint.
import type { Page } from './types';

export function tokenise(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s/_.-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

type SearchPage = Pick<Page, 'slug' | 'title' | 'summary' | 'body' | 'order'>;

interface Scored<T extends SearchPage> {
  page: T;
  score: number;
  matches: { field: string; snippet: string }[];
}

function snippet(body: string, idx: number, length: number, radius = 80): string {
  const start = Math.max(0, idx - radius);
  const end = Math.min(body.length, idx + length + radius);
  const pre = start > 0 ? '…' : '';
  const post = end < body.length ? '…' : '';
  return (pre + body.slice(start, end) + post).replace(/\s+/g, ' ').trim();
}

export function rankPages<T extends SearchPage>(pages: T[], rawQuery: string, limit: number): Scored<T>[] {
  const tokens = tokenise(rawQuery);
  if (tokens.length === 0) return [];
  const phrase = rawQuery.toLowerCase();
  const scored: Scored<T>[] = [];
  for (const page of pages) {
    const fields = {
      title: page.title.toLowerCase(),
      slug: page.slug.toLowerCase(),
      summary: page.summary.toLowerCase(),
      body: page.body.toLowerCase(),
    };
    let score = 0;
    const matches: { field: string; snippet: string }[] = [];
    for (const t of tokens) {
      if (fields.title.includes(t)) score += 8;
      if (fields.slug.includes(t)) score += 6;
      if (fields.summary.includes(t)) score += 4;
      const first = fields.body.indexOf(t);
      if (first < 0) continue;
      if (matches.length < 2) {
        matches.push({ field: 'body', snippet: snippet(page.body, first, t.length) });
      }
      // Only the first six non-overlapping hits contribute to a term's score.
      let at = first;
      for (let hits = 0; hits < 6 && at >= 0; hits++) {
        score++;
        at = fields.body.indexOf(t, at + t.length);
      }
    }
    // Phrase bonus
    if (fields.title.includes(phrase)) score += 12;
    if (score > 0) scored.push({ page, score, matches });
  }
  scored.sort((a, b) => b.score - a.score || a.page.order - b.page.order);
  return scored.slice(0, limit);
}
