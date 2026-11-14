import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const docs = [
  {
    module: "menu",
    title: "Menu basics",
    sourceUri: "docs/PRODUCT.md#menu",
    chunks: [
      "In Cullinos, menu items belong to categories. Each item has a name, base price, optional variants, and optional modifiers. Create a category before adding items.",
      "To add a menu item: open Menu, choose a category, enter name and price, set veg/non-veg if needed, then save.",
    ],
  },
  {
    module: "pos",
    title: "POS and billing",
    sourceUri: "docs/PRODUCT.md#pos",
    chunks: [
      "The POS creates tickets for dine-in, takeaway, or delivery. Add items, then collect payment. Kitchen tickets go to KDS by station routing.",
    ],
  },
  {
    module: "reports",
    title: "Sales reports",
    sourceUri: "docs/PRODUCT.md#reports",
    chunks: [
      "Daily sales summaries count completed orders only. Open tickets and cancellations are excluded from revenue.",
    ],
  },
  {
    module: "security",
    title: "AI Guide safety",
    sourceUri: "ai-guide",
    chunks: [
      "The AI Guide never runs SQL and never changes data without an explicit Approve step for write actions. Tenant identity comes from the signed-in session.",
    ],
  },
];

await prisma.aiKnowledgeChunk.deleteMany({});
await prisma.aiKnowledgeDocument.deleteMany({ where: { product: "cullinos" } });

let chunks = 0;
for (const d of docs) {
  const created = await prisma.aiKnowledgeDocument.create({
    data: {
      product: "cullinos",
      module: d.module,
      title: d.title,
      language: "en",
      version: "1",
      sourceUri: d.sourceUri,
      published: true,
      chunks: {
        create: d.chunks.map((chunkText) => ({
          chunkText,
          metadataJson: { module: d.module },
        })),
      },
    },
    include: { chunks: true },
  });
  chunks += created.chunks.length;
}

try {
  const articles = await prisma.knowledgeArticle.findMany({
    where: { published: true },
    take: 200,
  });
  for (const a of articles) {
    const text = [a.title, a.summary || "", a.body].join("\n\n").replace(/\s+/g, " ").trim();
    const parts = [];
    for (let i = 0; i < text.length; i += 900) parts.push(text.slice(i, i + 900));
    if (!parts.length) continue;
    const created = await prisma.aiKnowledgeDocument.create({
      data: {
        product: "cullinos",
        module: a.category || "support",
        title: a.title,
        language: "en",
        version: "kb",
        sourceUri: `support/kb/${a.slug}`,
        published: true,
        chunks: {
          create: parts.map((chunkText) => ({
            chunkText,
            metadataJson: { slug: a.slug },
          })),
        },
      },
      include: { chunks: true },
    });
    chunks += created.chunks.length;
  }
} catch (err) {
  // Local DBs may not have support KB tables yet; curated docs alone are enough.
  console.warn("skip_kb_articles", err instanceof Error ? err.message.split("\n")[0] : err);
}

const docsCount = await prisma.aiKnowledgeDocument.count({ where: { product: "cullinos" } });
console.log(`seeded_docs ${docsCount} chunks ${chunks}`);
await prisma.$disconnect();
