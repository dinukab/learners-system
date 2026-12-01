-- CreateEnum
CREATE TYPE "Transmission" AS ENUM ('MANUAL', 'AUTOMATIC');

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('AVAILABLE', 'MAINTENANCE', 'UNAVAILABLE', 'RETIRED');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT');

-- AlterTable
ALTER TABLE "schools" ADD COLUMN     "close_minute" INTEGER NOT NULL DEFAULT 1020,
ADD COLUMN     "lesson_minutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "open_days" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
ADD COLUMN     "open_minute" INTEGER NOT NULL DEFAULT 480;

-- CreateTable
CREATE TABLE "instructors" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "licence_no" TEXT,
    "licence_expiry" DATE,
    "instructor_licence_no" TEXT,
    "instructor_licence_expiry" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "instructors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_vehicle_classes" (
    "instructor_id" UUID NOT NULL,
    "vehicle_class_id" UUID NOT NULL,

    CONSTRAINT "instructor_vehicle_classes_pkey" PRIMARY KEY ("instructor_id","vehicle_class_id")
);

-- CreateTable
CREATE TABLE "instructor_working_hours" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,

    CONSTRAINT "instructor_working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_leave" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instructor_leave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "registration_no" TEXT NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER,
    "vehicle_class_id" UUID NOT NULL,
    "transmission" "Transmission" NOT NULL DEFAULT 'MANUAL',
    "status" "VehicleStatus" NOT NULL DEFAULT 'AVAILABLE',
    "insurance_expiry" DATE,
    "revenue_licence_expiry" DATE,
    "emission_test_expiry" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_maintenance" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "performed_on" DATE NOT NULL,
    "cost_cents" INTEGER,
    "odometer_km" INTEGER,
    "notes" TEXT,
    "next_due_on" DATE,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "vehicle_id" UUID,
    "vehicle_class_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "location" TEXT,
    "notes" TEXT,
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "reschedule_count" INTEGER NOT NULL DEFAULT 0,
    "attendance" "AttendanceStatus",
    "actual_minutes" INTEGER,
    "attendance_notes" TEXT,
    "attendance_recorded_at" TIMESTAMPTZ(3),
    "attendance_recorded_by_id" UUID,
    "feedback_ratings" JSONB,
    "feedback_notes" TEXT,
    "feedback_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instructors_user_id_key" ON "instructors"("user_id");

-- CreateIndex
CREATE INDEX "instructors_school_id_is_active_idx" ON "instructors"("school_id", "is_active");

-- CreateIndex
CREATE INDEX "instructor_working_hours_instructor_id_weekday_idx" ON "instructor_working_hours"("instructor_id", "weekday");

-- CreateIndex
CREATE INDEX "instructor_leave_instructor_id_start_at_idx" ON "instructor_leave"("instructor_id", "start_at");

-- CreateIndex
CREATE INDEX "vehicles_school_id_status_idx" ON "vehicles"("school_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_school_id_registration_no_key" ON "vehicles"("school_id", "registration_no");

-- CreateIndex
CREATE INDEX "vehicle_maintenance_vehicle_id_performed_on_idx" ON "vehicle_maintenance"("vehicle_id", "performed_on" DESC);

-- CreateIndex
CREATE INDEX "bookings_school_id_start_at_idx" ON "bookings"("school_id", "start_at");

-- CreateIndex
CREATE INDEX "bookings_instructor_id_start_at_idx" ON "bookings"("instructor_id", "start_at");

-- CreateIndex
CREATE INDEX "bookings_vehicle_id_start_at_idx" ON "bookings"("vehicle_id", "start_at");

-- CreateIndex
CREATE INDEX "bookings_learner_id_start_at_idx" ON "bookings"("learner_id", "start_at");

-- AddForeignKey
ALTER TABLE "instructors" ADD CONSTRAINT "instructors_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructors" ADD CONSTRAINT "instructors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_vehicle_classes" ADD CONSTRAINT "instructor_vehicle_classes_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_vehicle_classes" ADD CONSTRAINT "instructor_vehicle_classes_vehicle_class_id_fkey" FOREIGN KEY ("vehicle_class_id") REFERENCES "vehicle_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_working_hours" ADD CONSTRAINT "instructor_working_hours_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_leave" ADD CONSTRAINT "instructor_leave_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_vehicle_class_id_fkey" FOREIGN KEY ("vehicle_class_id") REFERENCES "vehicle_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_maintenance" ADD CONSTRAINT "vehicle_maintenance_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_class_id_fkey" FOREIGN KEY ("vehicle_class_id") REFERENCES "vehicle_classes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Overlap protection (not expressible in schema.prisma) ──────────────────
-- Two active bookings may never overlap for the same instructor, vehicle or
-- learner. Cancelled bookings don't count. Ranges are [start, end), so a
-- lesson ending at 09:00 and one starting at 09:00 don't clash.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_instructor_no_overlap"
  EXCLUDE USING gist ("instructor_id" WITH =, tstzrange("start_at", "end_at", '[)') WITH &&)
  WHERE ("status" <> 'CANCELLED');

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_no_overlap"
  EXCLUDE USING gist ("vehicle_id" WITH =, tstzrange("start_at", "end_at", '[)') WITH &&)
  WHERE ("status" <> 'CANCELLED' AND "vehicle_id" IS NOT NULL);

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_learner_no_overlap"
  EXCLUDE USING gist ("learner_id" WITH =, tstzrange("start_at", "end_at", '[)') WITH &&)
  WHERE ("status" <> 'CANCELLED');

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_end_after_start" CHECK ("end_at" > "start_at");
ALTER TABLE "instructor_working_hours" ADD CONSTRAINT "working_hours_valid"
  CHECK ("weekday" BETWEEN 0 AND 6 AND "start_minute" >= 0 AND "end_minute" <= 1440 AND "end_minute" > "start_minute");
ALTER TABLE "instructor_leave" ADD CONSTRAINT "leave_end_after_start" CHECK ("end_at" > "start_at");
