# Cullinos AI Guide

Tenant-aware assistant (Admin, POS, KDS) backed by **Groq**. The model never talks to Postgres; the Nest `ai-guide` module owns orchestration, tool allowlists, approvals, and domain calls.

## Local setup

1. Add server-only env (see `.env.example`):

```bash
GROQ_API_KEY=           # from https://console.groq.com/ — rotate if ever pasted in chat
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_MODEL=openai/gpt-oss-120b
GROQ_FAST_MODEL=openai/gpt-oss-20b
AI_MAX_TOOL_ROUNDS=4
AI_APPROVAL_TTL_MINUTES=10
AI_ENABLE_VOICE=false
OPENAI_API_KEY=         # optional; enables embedding-based RAG
```

2. Apply migration: `npm run db:migrate` (or `db:migrate:deploy` on servers).
3. Restart API. First `search_help_docs` / chat auto-reindexes curated knowledge + published `knowledge_articles`.
4. Optional reindex: `POST /api/v1/ai/knowledge/reindex` (requires `settings:update`).

Platform Config UI also exposes the **Groq** group (same keys).

## API (prefix `/api/v1`)

| Method | Path | Notes |
|--------|------|--------|
| GET | `/ai/health` | Groq reachability |
| POST | `/ai/chat` | Message + optional route/module context |
| GET | `/ai/conversations` | Current user |
| GET | `/ai/conversations/:id` | Ownership scoped |
| POST | `/ai/actions/:id/approve` | Re-checks permission + hash + expiry |
| POST | `/ai/actions/:id/reject` | |
| GET | `/ai/progress` | Role-filtered lessons |
| POST | `/ai/progress/:lessonId/complete` | Explicit confirmation |
| POST | `/ai/feedback` | |
| POST | `/ai/voice/transcribe` | Multipart `file`; requires `AI_ENABLE_VOICE=true` |
| POST | `/ai/knowledge/reindex` | Owner/settings |

Tenant id always comes from JWT (`organizationId`), never from the body or tool args.

## Tools (v1)

**Read:** `search_help_docs`, `get_menu_categories`, `get_menu_item`, `get_daily_sales_summary`, `get_inventory_alerts`, `get_staff_list`, `get_active_coupons`, `get_tables_for_outlet`, `get_order`.

**Write (preview → approve → execute):** `preview_create_menu_item` / `execute_create_menu_item`, `preview_update_menu_item` / `execute_update_menu_item`.

Out of scope: payments, refunds, credentials, cross-tenant access, model SQL.

## Monitoring

- Audit rows in `ai_audit_logs` (proposal / execute / fail / feedback).
- Throttle on chat / approve / voice.
- If Groq is down, chat returns a soft fallback; core Cullinos keeps working.

## Embeddings note

Postgres image is `postgres:16-alpine` (no pgvector). Chunk embeddings are stored as JSON float arrays when `OPENAI_API_KEY` is set; otherwise retrieval uses keyword scoring. Upgrade path: pgvector-capable image + SQL `vector` column.
