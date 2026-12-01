-- One row per attempt number for each learner, exam type and class
-- (written exams have no class, so NULLs must count as equal).
CREATE UNIQUE INDEX "exams_attempt_unique" ON "exams" ("learner_id", "type", "vehicle_class_id", "attempt_no") NULLS NOT DISTINCT;
ALTER TABLE "exams" ADD CONSTRAINT "exams_score_valid" CHECK ("score" IS NULL OR "score_out_of" IS NULL OR "score" <= "score_out_of");
ALTER TABLE "exams" ADD CONSTRAINT "exams_start_minute_valid" CHECK ("start_minute" IS NULL OR "start_minute" BETWEEN 0 AND 1439);
