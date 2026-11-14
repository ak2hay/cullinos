import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PlatformConfigService } from "../platform-config/platform-config.service";
import { CURATED_KNOWLEDGE } from "./curated-knowledge";

export type RagHit = {
  title: string;
  module: string;
  chunkText: string;
  sourceUri?: string | null;
  score: number;
};

function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function keywordScore(query: string, text: string): number {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097F]+/i)
    .filter((t) => t.length > 2);
  if (!terms.length) return 0;
  const hay = text.toLowerCase();
  let hits = 0;
  for (const t of terms) if (hay.includes(t)) hits++;
  return hits / terms.length;
}

@Injectable()
export class AiRagService {
  private readonly logger = new Logger(AiRagService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformConfig: PlatformConfigService,
  ) {}

  async reindex(): Promise<{ documents: number; chunks: number }> {
    // Wipe product corpus (not tenant data) and rebuild from curated + published KB articles.
    await this.prisma.aiKnowledgeChunk.deleteMany({});
    await this.prisma.aiKnowledgeDocument.deleteMany({ where: { product: "cullinos" } });

    let documents = 0;
    let chunks = 0;

    for (const doc of CURATED_KNOWLEDGE) {
      const created = await this.prisma.aiKnowledgeDocument.create({
        data: {
          product: "cullinos",
          module: doc.module,
          title: doc.title,
          language: "en",
          version: "1",
          sourceUri: doc.sourceUri,
          published: true,
          chunks: {
            create: await Promise.all(
              doc.chunks.map(async (chunkText) => ({
                chunkText,
                metadataJson: { module: doc.module },
                embedding: await this.embedOptional(chunkText),
              })),
            ),
          },
        },
        include: { chunks: true },
      });
      documents++;
      chunks += created.chunks.length;
    }

    const articles = await this.prisma.knowledgeArticle.findMany({
      where: { published: true },
      take: 200,
    });
    for (const article of articles) {
      const parts = splitChunks(`${article.title}\n\n${article.summary ?? ""}\n\n${article.body}`);
      const created = await this.prisma.aiKnowledgeDocument.create({
        data: {
          product: "cullinos",
          module: article.category || "support",
          title: article.title,
          language: "en",
          version: "kb",
          sourceUri: `support/kb/${article.slug}`,
          published: true,
          chunks: {
            create: await Promise.all(
              parts.map(async (chunkText) => ({
                chunkText,
                metadataJson: { slug: article.slug, category: article.category },
                embedding: await this.embedOptional(chunkText),
              })),
            ),
          },
        },
        include: { chunks: true },
      });
      documents++;
      chunks += created.chunks.length;
    }

    return { documents, chunks };
  }

  async search(query: string, limit = 5): Promise<RagHit[]> {
    const count = await this.prisma.aiKnowledgeDocument.count({
      where: { published: true, product: "cullinos" },
    });
    if (count === 0) {
      await this.reindex().catch((err) =>
        this.logger.warn(`Auto-reindex failed: ${err instanceof Error ? err.message : "unknown"}`),
      );
    }

    const rows = await this.prisma.aiKnowledgeChunk.findMany({
      where: { document: { published: true, product: "cullinos" } },
      include: { document: true },
      take: 400,
    });

    const queryEmbedding = await this.embedOptional(query);
    const scored: RagHit[] = rows.map((row) => {
      const emb = Array.isArray(row.embedding) ? (row.embedding as number[]) : null;
      const vectorScore =
        queryEmbedding && emb ? cosine(queryEmbedding, emb) : 0;
      const textScore = keywordScore(query, `${row.document.title} ${row.chunkText}`);
      const score = Math.max(vectorScore, textScore * 0.85);
      return {
        title: row.document.title,
        module: row.document.module,
        chunkText: row.chunkText,
        sourceUri: row.document.sourceUri,
        score,
      };
    });

    return scored
      .filter((h) => h.score > 0.12)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  private async embedOptional(text: string): Promise<number[] | undefined> {
    const key = (await this.platformConfig.getAsync("OPENAI_API_KEY"))?.trim();
    if (!key) return undefined;
    try {
      const res = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "text-embedding-3-small",
          input: text.slice(0, 6000),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return undefined;
      const json = (await res.json()) as { data?: Array<{ embedding: number[] }> };
      return json.data?.[0]?.embedding;
    } catch {
      return undefined;
    }
  }
}

function splitChunks(text: string, maxLen = 900): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned ? [cleaned] : [];
  const parts: string[] = [];
  for (let i = 0; i < cleaned.length; i += maxLen) {
    parts.push(cleaned.slice(i, i + maxLen));
  }
  return parts;
}
