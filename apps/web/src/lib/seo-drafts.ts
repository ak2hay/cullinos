import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { getSiteUrl } from './urls';

const ROOT = path.join(process.cwd(), 'content/seo');
const PUBLISH_DATE = '21 October 2026';

export interface SeoDraft {
  url: string;
  title: string;
  description: string;
  h1: string;
  jsonLd: Record<string, unknown> | null;
  body: string;
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

function fillTokens(text: string): string {
  const og = `${getSiteUrl()}/opengraph-image`;
  return text
    .replaceAll('{{LAST_REVIEWED_DATE}}', PUBLISH_DATE)
    .replaceAll('{{PUBLISH_DATE}}', PUBLISH_DATE)
    .replaceAll('{{OG_IMAGE_URL}}', og)
    .replace(/\{\{link ([^}]+) when live\}\}/g, '$1');
}

/** Drop any sentence that still has an unresolved {{confirm ...}} tag. */
function stripConfirm(text: string): string {
  return text
    .split('\n')
    .flatMap((line) => {
      if (!line.includes('{{confirm')) return [line];
      const kept = line
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !sentence.includes('{{confirm'))
        .join(' ')
        .trim();
      return kept ? [kept] : [];
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

function splitBody(content: string): { jsonLd: Record<string, unknown> | null; body: string } {
  const match = content.match(/```json\s*([\s\S]*?)```/);
  let jsonLd: Record<string, unknown> | null = null;
  let body = content;
  if (match && match.index != null) {
    try {
      jsonLd = JSON.parse(stripConfirm(fillTokens(match[1]))) as Record<string, unknown>;
    } catch {
      jsonLd = null;
    }
    body = content.slice(0, match.index) + content.slice(match.index + match[0].length);
  }
  body = stripConfirm(fillTokens(body.replace(/<!--[\s\S]*?-->/g, ''))).trim();
  return { jsonLd, body };
}

let cache: SeoDraft[] | null = null;

export function listSeoDrafts(): SeoDraft[] {
  if (cache) return cache;
  const drafts = walk(ROOT).flatMap((file) => {
    const raw = fs.readFileSync(file, 'utf8');
    const { data, content } = matter(raw);
    const url = typeof data.url === 'string' ? data.url : '';
    if (!url.startsWith('/')) return [];
    const { jsonLd, body } = splitBody(content);
    return [
      {
        url,
        title: String(data.title_tag ?? data.h1 ?? url),
        description: String(data.meta_description ?? ''),
        h1: String(data.h1 ?? ''),
        jsonLd,
        body,
      },
    ];
  });
  cache = drafts;
  return drafts;
}

export function getSeoDraft(url: string): SeoDraft | undefined {
  return listSeoDrafts().find((draft) => draft.url === url);
}

/** Slugs one level under `prefix`, e.g. prefix `/features` → `gst-billing`. */
export function seoDraftSlugs(prefix: string): string[] {
  const base = prefix.endsWith('/') ? prefix : `${prefix}/`;
  return listSeoDrafts()
    .filter((draft) => draft.url.startsWith(base))
    .map((draft) => draft.url.slice(base.length))
    .filter((slug) => slug.length > 0 && !slug.includes('/'));
}

/** Solutions that keep main's hand-built pages instead of the SEO draft route. */
export const STATIC_SOLUTION_SLUGS = new Set(['cafes', 'restaurants', 'food-trucks']);
