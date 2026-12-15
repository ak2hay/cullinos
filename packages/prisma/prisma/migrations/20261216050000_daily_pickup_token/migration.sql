-- Daily 3-digit pickup token: unique per outlet per business day instead of forever.
ALTER TABLE "orders" ADD COLUMN "pickup_day" TEXT;

DROP INDEX "orders_outlet_id_pickup_code_key";

-- Legacy rows have NULL pickup_day, and NULLs never collide, so old 6-char codes stay valid.
CREATE UNIQUE INDEX "orders_outlet_id_pickup_day_pickup_code_key" ON "orders"("outlet_id", "pickup_day", "pickup_code");
