-- DropIndex
DROP INDEX "vehicles_school_id_registration_no_key";

-- AlterTable
ALTER TABLE "instructors" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "vehicles_school_id_registration_no_idx" ON "vehicles"("school_id", "registration_no");

-- Registration numbers stay unique among vehicles that aren't deleted, so a deleted
-- vehicle's number can be used again.
CREATE UNIQUE INDEX "vehicles_registration_no_active" ON "vehicles" ("school_id", "registration_no") WHERE "deleted_at" IS NULL;
