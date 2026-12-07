-- Tables idle for 2 h are auto-released; existing rows start their idle clock at migration time.
ALTER TABLE "tables" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
