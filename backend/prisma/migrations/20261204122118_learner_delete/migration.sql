-- DropIndex
DROP INDEX "learners_school_id_email_key";

-- DropIndex
DROP INDEX "learners_school_id_nic_key";

-- AlterTable
ALTER TABLE "learners" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "learners_school_id_nic_idx" ON "learners"("school_id", "nic");

-- CreateIndex
CREATE INDEX "learners_school_id_email_idx" ON "learners"("school_id", "email");

-- A deleted learner's NIC and email can be registered again.
CREATE UNIQUE INDEX "learners_nic_active" ON "learners" ("school_id", "nic") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "learners_email_active" ON "learners" ("school_id", "email") WHERE "deleted_at" IS NULL;
