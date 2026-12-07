-- Self-serve list prices: Starter ₹499, QSR ₹999, Professional ₹1,499.
-- Clear Razorpay plan ids so the next sync creates gateway plans at the new
-- amount. Bootstrap only clears the id when the stored price still differs.

UPDATE "plans"
SET "price_monthly" = 499,
    "price_yearly" = 4999,
    "razorpay_plan_id_monthly" = NULL,
    "updated_at" = NOW()
WHERE "slug" = 'starter';

UPDATE "plans"
SET "price_monthly" = 999,
    "price_yearly" = 9999,
    "razorpay_plan_id_monthly" = NULL,
    "updated_at" = NOW()
WHERE "slug" = 'qsr';

UPDATE "plans"
SET "price_monthly" = 1499,
    "price_yearly" = 14999,
    "razorpay_plan_id_monthly" = NULL,
    "updated_at" = NOW()
WHERE "slug" = 'professional';

-- Marketing cards store paise. Live pricing prefers these over code defaults.
UPDATE "marketing_pricing_cards"
SET "price_monthly" = 49900, "price_yearly" = 499900, "updated_at" = NOW()
WHERE "plan_key" = 'STARTER';

UPDATE "marketing_pricing_cards"
SET "price_monthly" = 99900, "price_yearly" = 999900, "updated_at" = NOW()
WHERE "plan_key" = 'QSR';

UPDATE "marketing_pricing_cards"
SET "price_monthly" = 149900, "price_yearly" = 1499900, "updated_at" = NOW()
WHERE "plan_key" = 'PROFESSIONAL';
