-- Store server (offline edge) sync: change log, cursors, conflicts, registered store servers.
-- CreateTable
CREATE TABLE "store_servers" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "outlet_ids" TEXT[],
    "token_hash" TEXT NOT NULL,
    "last_sync_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_servers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_changes" (
    "seq" BIGSERIAL NOT NULL,
    "table_name" TEXT NOT NULL,
    "row_id" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "row" JSONB,
    "org_id" TEXT,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_changes_pkey" PRIMARY KEY ("seq")
);

-- CreateTable
CREATE TABLE "sync_cursors" (
    "id" TEXT NOT NULL,
    "pushed_seq" BIGINT NOT NULL DEFAULT 0,
    "pulled_seq" BIGINT NOT NULL DEFAULT 0,
    "last_sync_at" TIMESTAMP(3),
    "last_error" TEXT,

    CONSTRAINT "sync_cursors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_conflicts" (
    "id" TEXT NOT NULL,
    "org_id" TEXT,
    "table_name" TEXT NOT NULL,
    "row_id" TEXT NOT NULL,
    "winner" TEXT NOT NULL,
    "lost_row" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "store_servers_token_hash_key" ON "store_servers"("token_hash");

-- CreateIndex
CREATE INDEX "store_servers_organization_id_idx" ON "store_servers"("organization_id");

-- CreateIndex
CREATE INDEX "sync_changes_org_id_seq_idx" ON "sync_changes"("org_id", "seq");

-- CreateIndex
CREATE INDEX "sync_changes_table_name_row_id_idx" ON "sync_changes"("table_name", "row_id");

-- CreateIndex
CREATE INDEX "sync_conflicts_org_id_created_at_idx" ON "sync_conflicts"("org_id", "created_at");

-- AddForeignKey
ALTER TABLE "store_servers" ADD CONSTRAINT "store_servers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Logs one row change into sync_changes. Attached per table by EdgeSyncTriggersService.
-- TG_ARGV[0]: SQL returning the row's organization id from $1 (the row as jsonb); '' = global table.
-- Rows written by the sync applier set cullinos.sync_origin = 'remote' and are not logged (no echo).
-- TG_ARGV[1] = 'edge' on a store server: log everything. In the cloud only orgs with an active store server are logged.
CREATE OR REPLACE FUNCTION cullinos_log_change() RETURNS trigger AS $$
DECLARE
  r jsonb;
  org text;
BEGIN
  IF current_setting('cullinos.sync_origin', true) = 'remote' THEN
    RETURN NULL;
  END IF;
  r := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  IF TG_ARGV[0] <> '' THEN
    EXECUTE TG_ARGV[0] INTO org USING r;
    IF TG_ARGV[1] IS DISTINCT FROM 'edge' AND (
      org IS NULL OR NOT EXISTS (
        SELECT 1 FROM store_servers s WHERE s.organization_id = org AND s.revoked_at IS NULL
      )
    ) THEN
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO sync_changes (table_name, row_id, op, "row", org_id)
  VALUES (TG_TABLE_NAME, r->>'id', TG_OP, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE r END, org);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
