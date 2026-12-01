-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('VOID', 'REFUND');

-- CreateEnum
CREATE TYPE "ExamType" AS ENUM ('WRITTEN', 'PRACTICAL', 'MOCK');

-- CreateEnum
CREATE TYPE "ExamResult" AS ENUM ('SCHEDULED', 'PASSED', 'FAILED', 'ABSENT');

-- CreateTable
CREATE TABLE "charges" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "charged_on" DATE NOT NULL,
    "due_on" DATE,
    "notes" TEXT,
    "created_by_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "receipt_no" TEXT NOT NULL,
    "receipt_year" INTEGER NOT NULL,
    "receipt_seq" INTEGER NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paid_on" DATE NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "received_by_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_adjustments" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "type" "AdjustmentType" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "method" "PaymentMethod",
    "adjusted_on" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_counters" (
    "school_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL,

    CONSTRAINT "receipt_counters_pkey" PRIMARY KEY ("school_id","year")
);

-- CreateTable
CREATE TABLE "exams" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "type" "ExamType" NOT NULL,
    "vehicle_class_id" UUID,
    "exam_date" DATE NOT NULL,
    "start_minute" INTEGER,
    "venue" TEXT,
    "attempt_no" INTEGER NOT NULL,
    "result" "ExamResult" NOT NULL DEFAULT 'SCHEDULED',
    "score" INTEGER,
    "score_out_of" INTEGER,
    "notes" TEXT,
    "created_by_id" UUID,
    "result_recorded_at" TIMESTAMPTZ(3),
    "result_recorded_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "exams_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "charges_school_id_learner_id_idx" ON "charges"("school_id", "learner_id");

-- CreateIndex
CREATE INDEX "payments_school_id_paid_on_idx" ON "payments"("school_id", "paid_on");

-- CreateIndex
CREATE INDEX "payments_learner_id_idx" ON "payments"("learner_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_school_id_receipt_no_key" ON "payments"("school_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "payments_school_id_receipt_year_receipt_seq_key" ON "payments"("school_id", "receipt_year", "receipt_seq");

-- CreateIndex
CREATE UNIQUE INDEX "payments_school_id_idempotency_key_key" ON "payments"("school_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_adjustments_payment_id_idx" ON "payment_adjustments"("payment_id");

-- CreateIndex
CREATE INDEX "exams_school_id_exam_date_idx" ON "exams"("school_id", "exam_date");

-- CreateIndex
CREATE INDEX "exams_learner_id_type_idx" ON "exams"("learner_id", "type");

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charges" ADD CONSTRAINT "charges_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_adjustments" ADD CONSTRAINT "payment_adjustments_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_adjustments" ADD CONSTRAINT "payment_adjustments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_vehicle_class_id_fkey" FOREIGN KEY ("vehicle_class_id") REFERENCES "vehicle_classes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Money rules the application also checks.
ALTER TABLE "charges" ADD CONSTRAINT "charges_amount_positive" CHECK ("amount_cents" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0);
ALTER TABLE "payment_adjustments" ADD CONSTRAINT "payment_adjustments_amount_positive" CHECK ("amount_cents" > 0);
-- A payment can be voided only once.
CREATE UNIQUE INDEX "payment_adjustments_one_void" ON "payment_adjustments" ("payment_id") WHERE "type" = 'VOID';
