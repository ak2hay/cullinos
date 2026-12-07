import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { normalizeBlogDate } from '@/lib/blog-date';
import { MARKETING_API_BASE } from '@/lib/marketing-content';
import { getSeoDraft, listSeoDrafts } from '@/lib/seo-drafts';

const contentDirectory = path.join(process.cwd(), 'content/blog');
const API_FETCH_TIMEOUT_MS = 5_000;

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_FETCH_TIMEOUT_MS);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export interface BlogPost {
  slug: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
  coverUrl?: string | null;
}

function getLocalBlogPosts(): BlogPost[] {
  if (!fs.existsSync(contentDirectory)) {
    return [];
  }

  const files = fs.readdirSync(contentDirectory).filter((file) => file.endsWith('.mdx'));

  return files
    .map((filename) => {
      const slug = filename.replace(/\.mdx$/, '');
      const raw = fs.readFileSync(path.join(contentDirectory, filename), 'utf8');
      const { data, content } = matter(raw);

      return {
        slug,
        title: String(data.title ?? slug),
        date: normalizeBlogDate(data.date),
        excerpt: String(data.excerpt ?? ''),
        content,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

async function fetchCmsBlogPosts(): Promise<BlogPost[]> {
  try {
    const res = await fetchWithTimeout(`${MARKETING_API_BASE}/public/marketing/blog`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      slug: string;
      title: string;
      excerpt: string;
      publishedAt?: string | null;
      coverAsset?: { url?: string | null } | null;
    }>;
    return rows.map((row) => ({
      slug: row.slug,
      title: row.title,
      date: normalizeBlogDate(row.publishedAt),
      excerpt: row.excerpt,
      content: '',
      coverUrl: row.coverAsset?.url,
    }));
  } catch {
    return [];
  }
}

async function fetchCmsBlogPost(slug: string): Promise<BlogPost | undefined> {
  try {
    const res = await fetchWithTimeout(`${MARKETING_API_BASE}/public/marketing/blog/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return undefined;
    const row = (await res.json()) as {
      slug: string;
      title: string;
      excerpt: string;
      body: string;
      publishedAt?: string | null;
      coverAsset?: { url?: string | null } | null;
    };
    return {
      slug: row.slug,
      title: row.title,
      date: normalizeBlogDate(row.publishedAt),
      excerpt: row.excerpt,
      content: row.body,
      coverUrl: row.coverAsset?.url,
    };
  } catch {
    return undefined;
  }
}

function seoBlogPosts(): BlogPost[] {
  return listSeoDrafts()
    .filter((draft) => draft.url.startsWith('/blog/'))
    .map((draft) => ({
      slug: draft.url.slice('/blog/'.length),
      title: draft.h1 || draft.title,
      date: '2026-10-21',
      excerpt: draft.description,
      content: draft.body,
    }));
}

export async function getBlogPosts(): Promise<BlogPost[]> {
  const bySlug = new Map<string, BlogPost>();
  for (const post of getLocalBlogPosts()) bySlug.set(post.slug, post);
  for (const post of seoBlogPosts()) bySlug.set(post.slug, post);
  for (const post of await fetchCmsBlogPosts()) {
    if (!bySlug.has(post.slug)) bySlug.set(post.slug, post);
  }
  return [...bySlug.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export async function getBlogPost(slug: string): Promise<BlogPost | undefined> {
  const draft = getSeoDraft(`/blog/${slug}`);
  if (draft) {
    return {
      slug,
      title: draft.h1 || draft.title,
      date: '2026-10-21',
      excerpt: draft.description,
      content: draft.body,
    };
  }
  const cmsPost = await fetchCmsBlogPost(slug);
  if (cmsPost) return cmsPost;
  return getLocalBlogPosts().find((post) => post.slug === slug);
}

export async function getBlogSlugs(): Promise<string[]> {
  const posts = await getBlogPosts();
  return posts.map((post) => post.slug);
}

/** @deprecated Use async getBlogPosts */
export function getBlogPostsSync(): BlogPost[] {
  return getLocalBlogPosts();
}

/** @deprecated Use async getBlogPost */
export function getBlogPostSync(slug: string): BlogPost | undefined {
  return getLocalBlogPosts().find((post) => post.slug === slug);
}

/** @deprecated Use async getBlogSlugs */
export function getBlogSlugsSync(): string[] {
  return getLocalBlogPosts().map((post) => post.slug);
}
