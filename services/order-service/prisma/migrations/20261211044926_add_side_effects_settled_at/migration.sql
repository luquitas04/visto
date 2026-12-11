-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "side_effects_settled_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "orders_status_side_effects_settled_at_idx" ON "orders"("status", "side_effects_settled_at");
