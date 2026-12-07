-- Cullinos AI Guide persistence.
-- shortcut: embeddings stored as JSON float[]; switch postgres image to pgvector when needed.

CREATE TYPE "AiConversationStatus" AS ENUM ('active', 'archived');
CREATE TYPE "AiActionRisk" AS ENUM ('read', 'low', 'medium', 'high', 'restricted');
CREATE TYPE "AiActionStatus" AS ENUM ('proposed', 'pending_approval', 'approved', 'rejected', 'executing', 'succeeded', 'failed', 'expired');
CREATE TYPE "AiApprovalStatus" AS ENUM ('pending', 'approved', 'rejected', 'expired', 'consumed');
CREATE TYPE "AiProgressStatus" AS ENUM ('not_started', 'in_progress', 'completed', 'skipped');

CREATE TABLE "ai_conversations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'admin',
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" "AiConversationStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "structured_payload" JSONB,
    "token_usage" JSONB,
    "model_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_actions" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "requested_by" TEXT NOT NULL,
    "tool_name" TEXT NOT NULL,
    "arguments_json" JSONB NOT NULL,
    "arguments_hash" TEXT NOT NULL,
    "risk_level" "AiActionRisk" NOT NULL,
    "status" "AiActionStatus" NOT NULL DEFAULT 'proposed',
    "idempotency_key" TEXT NOT NULL,
    "preview_summary" TEXT,
    "result_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "executed_at" TIMESTAMP(3),

    CONSTRAINT "ai_actions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_approvals" (
    "id" TEXT NOT NULL,
    "action_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "approver_user_id" TEXT NOT NULL,
    "action_hash" TEXT NOT NULL,
    "status" "AiApprovalStatus" NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "approved_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_approvals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_audit_logs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action_id" TEXT,
    "event_type" TEXT NOT NULL,
    "before_summary" TEXT,
    "after_summary" TEXT,
    "outcome" TEXT,
    "correlation_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_knowledge_documents" (
    "id" TEXT NOT NULL,
    "product" TEXT NOT NULL DEFAULT 'cullinos',
    "module" TEXT NOT NULL DEFAULT 'general',
    "title" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "version" TEXT NOT NULL DEFAULT '1',
    "source_uri" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_knowledge_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_knowledge_chunks" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "chunk_text" TEXT NOT NULL,
    "metadata_json" JSONB,
    "embedding" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_knowledge_chunks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_user_progress" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "lesson_id" TEXT NOT NULL,
    "status" "AiProgressStatus" NOT NULL DEFAULT 'not_started',
    "completed_at" TIMESTAMP(3),
    "evidence_json" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_user_progress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_settings" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "allowed_languages" TEXT[] DEFAULT ARRAY['en', 'hi', 'hinglish']::TEXT[],
    "voice_enabled" BOOLEAN NOT NULL DEFAULT false,
    "model_override" TEXT,
    "retention_days" INTEGER NOT NULL DEFAULT 90,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_actions_idempotency_key_key" ON "ai_actions"("idempotency_key");
CREATE UNIQUE INDEX "ai_user_progress_organization_id_user_id_lesson_id_key" ON "ai_user_progress"("organization_id", "user_id", "lesson_id");
CREATE UNIQUE INDEX "ai_settings_organization_id_key" ON "ai_settings"("organization_id");

CREATE INDEX "ai_conversations_organization_id_user_id_created_at_idx" ON "ai_conversations"("organization_id", "user_id", "created_at");
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");
CREATE INDEX "ai_actions_organization_id_status_created_at_idx" ON "ai_actions"("organization_id", "status", "created_at");
CREATE INDEX "ai_actions_conversation_id_idx" ON "ai_actions"("conversation_id");
CREATE INDEX "ai_approvals_organization_id_status_expires_at_idx" ON "ai_approvals"("organization_id", "status", "expires_at");
CREATE INDEX "ai_approvals_action_id_idx" ON "ai_approvals"("action_id");
CREATE INDEX "ai_audit_logs_organization_id_created_at_idx" ON "ai_audit_logs"("organization_id", "created_at");
CREATE INDEX "ai_audit_logs_correlation_id_idx" ON "ai_audit_logs"("correlation_id");
CREATE INDEX "ai_knowledge_documents_published_product_language_idx" ON "ai_knowledge_documents"("published", "product", "language");
CREATE INDEX "ai_knowledge_chunks_document_id_idx" ON "ai_knowledge_chunks"("document_id");
CREATE INDEX "ai_user_progress_organization_id_user_id_idx" ON "ai_user_progress"("organization_id", "user_id");

ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_approvals" ADD CONSTRAINT "ai_approvals_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "ai_actions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_approvals" ADD CONSTRAINT "ai_approvals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "ai_actions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_knowledge_chunks" ADD CONSTRAINT "ai_knowledge_chunks_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "ai_knowledge_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_user_progress" ADD CONSTRAINT "ai_user_progress_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
