-- Yearly SaaS billing: additive only. Existing subscriptions default to monthly.
CREATE TYPE "BillingCycle" AS ENUM ('monthly', 'yearly');

ALTER TABLE "plans" ADD COLUMN "razorpay_plan_id_yearly" TEXT;

ALTER TABLE "subscriptions" ADD COLUMN "billing_cycle" "BillingCycle" NOT NULL DEFAULT 'monthly',
ADD COLUMN "pending_billing_cycle" "BillingCycle";
