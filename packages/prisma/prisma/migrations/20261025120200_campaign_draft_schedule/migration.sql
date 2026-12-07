-- New enum values must be committed before they are used. Prisma runs this file in one transaction;
-- ADD VALUE is allowed as long as the new labels are not referenced below.
ALTER TYPE "EmailCampaignStatus" ADD VALUE IF NOT EXISTS 'draft';
ALTER TYPE "EmailCampaignStatus" ADD VALUE IF NOT EXISTS 'scheduled';

ALTER TABLE "email_campaigns" ADD COLUMN "scheduled_at" TIMESTAMP(3);
ALTER TABLE "email_campaigns" ADD COLUMN "audience_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "sms_campaigns" ADD COLUMN "scheduled_at" TIMESTAMP(3);
ALTER TABLE "sms_campaigns" ADD COLUMN "audience_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
