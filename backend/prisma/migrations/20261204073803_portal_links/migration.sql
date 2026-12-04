-- AlterTable
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;

-- CreateTable
CREATE TABLE "portal_links" (
    "id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),
    "use_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "portal_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "portal_links_token_key" ON "portal_links"("token");

-- CreateIndex
CREATE INDEX "portal_links_learner_id_idx" ON "portal_links"("learner_id");

-- AddForeignKey
ALTER TABLE "portal_links" ADD CONSTRAINT "portal_links_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_links" ADD CONSTRAINT "portal_links_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- At most one active (not revoked) link per learner.
CREATE UNIQUE INDEX "portal_links_one_active_per_learner" ON "portal_links" ("learner_id") WHERE "revoked_at" IS NULL;
