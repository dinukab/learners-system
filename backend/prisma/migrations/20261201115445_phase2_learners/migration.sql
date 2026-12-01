-- CreateEnum
CREATE TYPE "LearnerStatus" AS ENUM ('LEAD', 'REGISTERED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "vehicle_classes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "vehicle_classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learners" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "registration_no" TEXT NOT NULL,
    "registration_year" INTEGER NOT NULL,
    "registration_seq" INTEGER NOT NULL,
    "paper_reg_no" TEXT,
    "registered_on" DATE NOT NULL,
    "status" "LearnerStatus" NOT NULL DEFAULT 'REGISTERED',
    "full_name" TEXT NOT NULL,
    "name_with_initials" TEXT NOT NULL,
    "personal_address" TEXT NOT NULL,
    "office_address" TEXT,
    "telephone" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "nic" TEXT,
    "birth_certificate_no" TEXT,
    "driving_licence_no" TEXT,
    "date_of_birth" DATE NOT NULL,
    "height_cm" INTEGER,
    "nationality" TEXT,
    "district" TEXT NOT NULL,
    "ds_office" TEXT,
    "ol_qualification" TEXT,
    "al_qualification" TEXT,
    "occupation" TEXT,
    "notes" TEXT,
    "user_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "learners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learner_vehicle_classes" (
    "learner_id" UUID NOT NULL,
    "vehicle_class_id" UUID NOT NULL,

    CONSTRAINT "learner_vehicle_classes_pkey" PRIMARY KEY ("learner_id","vehicle_class_id")
);

-- CreateTable
CREATE TABLE "learner_counters" (
    "school_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL,

    CONSTRAINT "learner_counters_pkey" PRIMARY KEY ("school_id","year")
);

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_classes_code_key" ON "vehicle_classes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "learners_user_id_key" ON "learners"("user_id");

-- CreateIndex
CREATE INDEX "learners_school_id_status_idx" ON "learners"("school_id", "status");

-- CreateIndex
CREATE INDEX "learners_school_id_mobile_idx" ON "learners"("school_id", "mobile");

-- CreateIndex
CREATE INDEX "learners_school_id_date_of_birth_idx" ON "learners"("school_id", "date_of_birth");

-- CreateIndex
CREATE UNIQUE INDEX "learners_school_id_registration_no_key" ON "learners"("school_id", "registration_no");

-- CreateIndex
CREATE UNIQUE INDEX "learners_school_id_registration_year_registration_seq_key" ON "learners"("school_id", "registration_year", "registration_seq");

-- CreateIndex
CREATE UNIQUE INDEX "learners_school_id_nic_key" ON "learners"("school_id", "nic");

-- CreateIndex
CREATE UNIQUE INDEX "learners_school_id_email_key" ON "learners"("school_id", "email");

-- CreateIndex
CREATE INDEX "learner_vehicle_classes_vehicle_class_id_idx" ON "learner_vehicle_classes"("vehicle_class_id");

-- AddForeignKey
ALTER TABLE "learners" ADD CONSTRAINT "learners_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learners" ADD CONSTRAINT "learners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learners" ADD CONSTRAINT "learners_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learner_vehicle_classes" ADD CONSTRAINT "learner_vehicle_classes_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learner_vehicle_classes" ADD CONSTRAINT "learner_vehicle_classes_vehicle_class_id_fkey" FOREIGN KEY ("vehicle_class_id") REFERENCES "vehicle_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
