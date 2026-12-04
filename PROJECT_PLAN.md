# Driving School Management & Online Learning Platform: Project Plan

> Based on **SRS v1.0 (Draft for client review, 1 Dec 2026)**.
> Requirement IDs (FR-*, SEC-*) refer to that SRS.
> Status: **Phase 0 and Phase 1 complete (1 Dec 2026).** Next: Phase 2. Update the open decisions in [§10](#10-open-decisions-to-confirm-with-the-client) as the client confirms them.
>
> **Decisions made in Phase 1:** email-only sign-in (staff and learners); HttpOnly cookie sessions with the browser calling the Next.js origin, which proxies `/api/*` to NestJS; emails printed to the API log in development (real provider at trial deployment); passwords hashed with scrypt (`@nestjs/authentication`'s `PasswordHasher`, which satisfies SEC-01); tests on Vitest + SWC.

---

## Table of contents

1. [Overview](#1-overview)
2. [Tech stack & architecture](#2-tech-stack--architecture)
3. [Cross-cutting conventions](#3-cross-cutting-conventions)
4. [Database design](#4-database-design)
5. [Development phases](#5-development-phases)
   - [Phase 0: Discovery & setup](#phase-0--discovery--setup)
   - [Phase 1: Foundations](#phase-1--foundations)
   - [Phase 2: Core learner operations](#phase-2--core-learner-operations)
   - [Phase 3: Scheduling operations](#phase-3--scheduling-operations)
   - [Phase 4: Online learning (LMS)](#phase-4--online-learning-lms)
   - [Phase 5: Finance & examinations](#phase-5--finance--examinations)
   - [Phase 6: Reports & notifications](#phase-6--reports--notifications)
   - [Phase 7: Hardening, trial deployment & UAT](#phase-7--hardening-trial-deployment--uat)
   - [Phase 8: Production launch](#phase-8--production-launch)
6. [Timeline & milestones](#6-timeline--milestones)
7. [Testing strategy](#7-testing-strategy)
8. [Acceptance criteria checklist](#8-acceptance-criteria-checklist)
9. [Risks & mitigation](#9-risks--mitigation)
10. [Open decisions to confirm with the client](#10-open-decisions-to-confirm-with-the-client)
11. [Appendix A: API endpoints](#appendix-a--api-endpoints)
12. [Appendix B: Status values](#appendix-b--status-values)
13. [Appendix C: Requirement traceability](#appendix-c--requirement-traceability)

---

## 1. Overview

A web-based platform that centralises driving school operations and gives learners a self-service portal for theory study, schedules, payments and progress.

### Three connected experiences, one backend and one database

| Experience | Users | Purpose |
|---|---|---|
| **Admin / Owner dashboard** | Super Admin, School Admin | Manage school, users, learners, instructors, vehicles, courses, payments, exams, reports, settings |
| **Staff / Instructor workspace** | Receptionist, Instructor, Content Manager, Accountant | Registrations, bookings, attendance, training progress, learning content, finance (permission-based) |
| **Learner portal** | Learner | Own profile, courses and materials, schedule, progress, attendance, payments, exams, notifications |

### Goals
- Replace paper records and spreadsheets with centralised data.
- Remove booking conflicts through server-side and database-enforced availability checks.
- Publish structured theory courses (PDF, video, quizzes) and track learning progress.
- Record payments, instalments, balances and receipts accurately and auditably.
- Give management reports for operational and financial decisions.
- Start on a **free-tier trial deployment**, then move to **paid production** in a controlled way.

### In scope (first release)
Learner registration and profiles · staff/roles/permissions · lesson booking, calendar, reschedule, cancel · vehicles and maintenance · packages · LMS (courses, modules, lessons, PDF/video, quizzes, progress) · attendance and practical progress · payments, receipts, refunds · trial and official exams · notifications (in-app and email) · dashboards and reports · audit trail · backups and deployment docs.

### Out of scope (first release)
Native mobile app · online payment gateway · SMS/WhatsApp · Sinhala/Tamil UI · learner self-booking · government exam integration. Each can be added later as a change request.

---

## 2. Tech stack & architecture

The repository is already scaffolded with the stack below. The SRS choices "NestJS or Express" and "Prisma or Drizzle" are settled as **NestJS + Prisma**.

### 2.1 Stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | **Next.js 16 (App Router) + React 19 + TypeScript** | `frontend/`. Read `node_modules/next/dist/docs/` before coding, because the APIs are newer than common examples. |
| UI | **Tailwind CSS 4 + shadcn/ui** | Accessible components, responsive layouts |
| Client data | TanStack Query, React Hook Form + Zod | Shared Zod schemas where practical |
| Calendar | FullCalendar (or similar) | School, instructor and learner views |
| Backend | **NestJS 12** | `backend/`, ESM packages, modular domains |
| Validation | Zod via `StandardSchemaValidationPipe` | `@Body({ schema })` |
| ORM | **Prisma 7** (`prisma-client` generator, `@prisma/adapter-pg`) | Output to `src/generated/prisma`; migrations in `prisma/migrations` |
| Database | **PostgreSQL 16+** | Constraints, transactions, exclusion constraints (`btree_gist`) |
| Auth | `@nestjs/authentication` + `@nestjs/authorization` | scrypt hashes, server sessions (stored in Postgres) in HttpOnly cookies, `@Can()` policies |
| Other Nest packages | `@nestjs/config`, `@nestjs/throttler`, `@nestjs/swagger`, `@nestjs/storage`, `@nestjs/schedule`, `@nestjs/event-emitter`, `@nestjs/mail`, `@nestjs/idempotency`, `@nestjs/terminus`, `@nestjs/observe` | Use the first-party package before reaching for a third-party library |
| File storage | S3-compatible private bucket (for example Cloudflare R2) | Signed short-lived URLs |
| Video | Managed streaming provider (for example Bunny Stream or Cloudflare Stream); trial fallback is MP4 in a private bucket | Decided in Phase 0 |
| Email | SMTP / transactional provider (for example Resend or Brevo) | Through `@nestjs/mail` |
| Testing | Vitest + Supertest (backend), Playwright (E2E) | Vitest with SWC: Jest on Node 22 can't load Nest's ESM-only packages |
| CI | GitHub Actions | Lint, typecheck, test, build |

### 2.2 High-level architecture

```
┌──────────────┐     HTTPS      ┌──────────────────────┐   /api/v1 (cookie session)  ┌──────────────────────────┐
│   Browser    │ ─────────────▶ │  Next.js frontend    │ ──────────────────────────▶ │  NestJS API              │
│ (desktop /   │                │  admin · staff ·     │                             │  auth · RBAC · rules ·   │
│  mobile)     │ ◀── signed URL │  instructor · learner│                             │  validation · audit      │
└──────┬───────┘                └──────────────────────┘                             └───┬──────┬──────┬────────┘
       │  direct PDF / video download (short-lived signed URL)                           │      │      │
       ▼                                                                                 ▼      ▼      ▼
┌──────────────────┐   ┌──────────────────┐                                     ┌──────────┐ ┌──────┐ ┌──────────────┐
│ Object storage   │   │ Video provider   │◀── upload / token ──────────────────│PostgreSQL│ │Email │ │ Scheduler /  │
│ (private bucket) │   │ (streaming)      │                                     │          │ │      │ │ worker jobs  │
└──────────────────┘   └──────────────────┘                                     └──────────┘ └──────┘ └──────────────┘
```

### 2.3 Repository layout

```
learners_system/
├── PROJECT_PLAN.md
├── docker-compose.yml          # local Postgres (+ MinIO for S3 emulation)
├── .github/workflows/ci.yml
├── backend/
│   ├── prisma/schema.prisma
│   ├── prisma/migrations/
│   ├── prisma/seed.ts
│   ├── src/
│   │   ├── main.ts / app.module.ts
│   │   ├── common/             # guards, interceptors, filters, pagination, money, time utils
│   │   ├── prisma/             # PrismaService
│   │   └── modules/
│   │       ├── auth/  users/  rbac/  schools/  audit/  files/
│   │       ├── learners/  packages/  documents/
│   │       ├── instructors/  vehicles/  bookings/  attendance/
│   │       ├── lms/ (courses, modules, lessons, materials)  enrolments/  progress/  quizzes/
│   │       ├── payments/  exams/
│   │       └── notifications/  reports/  dashboard/
│   └── test/                   # e2e suites
└── frontend/
    └── src/
        ├── app/
        │   ├── (auth)/         # login, forgot/reset password, accept invitation
        │   ├── (admin)/        # dashboard, users, settings, reports
        │   ├── (staff)/        # learners, bookings, vehicles, payments, exams, courses
        │   ├── (instructor)/   # my lessons, attendance, feedback
        │   └── (learner)/      # portal: profile, courses, schedule, progress, payments, exams
        ├── components/         # ui (shadcn), forms, tables, calendar
        ├── lib/                # api client, auth helpers, formatters (date/currency)
        └── hooks/
```

### 2.4 Roles

| Role | Key permissions |
|---|---|
| Super Admin | Everything, including system configuration and audit access |
| School Admin / Owner | Everything within the school |
| Receptionist | Register learners, edit permitted fields, create bookings, view schedules |
| Instructor | Own assigned learners and lessons, attendance, progress, feedback |
| Content Manager | Courses, modules, materials, publish, view learning progress |
| Accountant | Charges, payments, receipts, refunds, finance reports |
| Learner | Own records and assigned content only |

Permissions are fine-grained strings (for example `learner.read`, `learner.read_sensitive`, `booking.create`, `payment.refund`, `course.publish`). Roles map to sets of permissions, and **every API route checks them**. Hiding UI elements is only a convenience.

---

## 3. Cross-cutting conventions

| Area | Convention |
|---|---|
| Tenancy | `school_id` on every business table; `branch_id` nullable (multi-branch ready). School is always derived from the session, **never from the request body**. |
| IDs | UUID v7 primary keys; human-readable numbers where needed (`LRN-2026-00001`, `RCP-2026-000001`) |
| Time | Store `timestamptz` in UTC; school setting `timezone` (default `Asia/Colombo`); format in the UI |
| Money | Integer minor units (cents) + currency code (default `LKR`); never floats |
| Deletion | Soft delete (`deleted_at`) / archive for operational records; financial rows are never deleted |
| Audit | Global interceptor and service helper write `audit_logs` (actor, action, entity, entity_id, before/after diff, IP, timestamp) for sensitive actions |
| API | REST under `/api/v1`, OpenAPI at `/api/docs`; list endpoints support `page`, `pageSize`, `sort`, filters |
| Errors | Consistent envelope `{ statusCode, error, message, details?, requestId }` |
| Validation | Zod schemas on every body, query and param |
| Concurrency | DB transactions for multi-step writes; exclusion constraints for bookings; idempotency keys for payments |
| Security | HttpOnly + Secure + SameSite cookies, CSRF token for mutating requests, narrow CORS, throttling on auth/upload |
| Code quality | oxlint + prettier, strict TypeScript, PR reviews, conventional commits |
| Environments | `development` / `staging` (trial) / `production`, each with its own `.env` and resources |

---

## 4. Database design

### 4.1 Tables by phase

| Phase | Tables |
|---|---|
| 1 Foundations | `schools`, `branches`, `school_settings`, `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `sessions`, `password_reset_tokens`, `invitations`, `audit_logs` |
| 2 Learners | `learners`, `staff_profiles`, `learner_documents`, `licence_categories`, `learner_licence_categories`, `packages`, `learner_packages` |
| 3 Scheduling | `instructors`, `instructor_qualifications`, `instructor_working_hours`, `instructor_leave`, `vehicles`, `vehicle_documents` (insurance/revenue licence expiry), `vehicle_maintenance`, `bookings`, `booking_history`, `attendance`, `lesson_feedback` |
| 4 LMS | `courses`, `course_modules`, `learning_lessons`, `learning_materials`, `course_assignments` (by learner / package / category), `learner_courses`, `lesson_progress`, `video_progress`, `quizzes`, `quiz_questions`, `quiz_options`, `quiz_attempts`, `quiz_answers`, `announcements` |
| 5 Finance & exams | `charges`, `payments`, `payment_allocations`, `payment_adjustments` (refunds/reversals), `receipt_sequences`, `examinations`, `readiness_criteria` |
| 6 Notifications | `notifications`, `notification_deliveries`, `notification_preferences` |

### 4.2 Key relationships
- School 1—N learners, users, instructors, vehicles, courses, bookings.
- User 1—0..1 learner / instructor / staff profile.
- Learner 1—N bookings, charges, payments, documents, exam attempts, course enrolments, learner_packages.
- Booking N—1 learner, instructor, vehicle (vehicle nullable for theory); booking 1—0..1 attendance, 1—N feedback.
- Course 1—N modules 1—N lessons 1—N materials; lesson 0..1 quiz.
- Progress rows are unique per `(learner_id, lesson_id)` and `(learner_id, material_id)`.

### 4.3 Integrity rules
- `UNIQUE (school_id, learner_no)`; `UNIQUE (email)` on users (case-insensitive with `citext` or a lower index).
- **Booking overlap prevention at DB level** (raw SQL in a Prisma migration):
  ```sql
  CREATE EXTENSION IF NOT EXISTS btree_gist;
  ALTER TABLE bookings ADD CONSTRAINT no_instructor_overlap
    EXCLUDE USING gist (instructor_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&)
    WHERE (status IN ('CONFIRMED'));
  ALTER TABLE bookings ADD CONSTRAINT no_vehicle_overlap
    EXCLUDE USING gist (vehicle_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&)
    WHERE (status IN ('CONFIRMED') AND vehicle_id IS NOT NULL);
  ALTER TABLE bookings ADD CONSTRAINT no_learner_overlap
    EXCLUDE USING gist (learner_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&)
    WHERE (status IN ('CONFIRMED'));
  ```
  The service layer still pre-checks availability so it can return friendly messages, and it maps constraint violations to `409 Conflict`.
- `learner_packages` copies package name, fee, hours and validity **at sale time** (the agreed terms never change if the package definition is edited later).
- Payments are **append-only**; corrections go in `payment_adjustments` linked to the original. Each payment carries a unique `idempotency_key`.
- Receipt numbers come from a per-school sequence row locked with `SELECT … FOR UPDATE` inside the payment transaction.
- Sensitive learner fields (NIC/passport, permit number) are only returned to holders of `learner.read_sensitive`, with optional column-level encryption.
- Indexes on every foreign key, on `bookings(start_at)`, `payments(paid_at)`, `learners(school_id, status)`, and trigram indexes for learner search (name, phone, NIC).

---

## 5. Development phases

Each phase ends with a **demo**, green CI, and its **exit criteria** met. Order follows the SRS: core data and auth → learners → scheduling → LMS → finance → reports. Finance and reports are built on real learner and booking records, not mock data.

---

### Phase 0: Discovery & setup
**Duration:** 1 week · **Goal:** decisions confirmed, tooling ready, designs agreed.

**Tasks**
- [ ] Walk through the SRS with the client; resolve [open decisions](#10-open-decisions-to-confirm-with-the-client) (at least business structure, course assignment, video hosting, PDF download policy, notification channels).
- [ ] Choose providers: trial DB (Neon / Prisma Postgres), API host (Railway / Render), frontend host (Vercel), storage (Cloudflare R2), video, email.
- [ ] Repo setup: root README, `docker-compose.yml` (Postgres 16 + MinIO + Mailpit), `.env.example` for both apps, prettier/oxlint/eslint, strict TS.
- [ ] GitHub Actions CI: install → lint → typecheck → unit tests → build (frontend and backend).
- [ ] Backend base: `@nestjs/config` with env validation, `PrismaService`, global validation pipe, error filter, request ID, `/api/v1` prefix, Swagger, `/health` (terminus).
- [ ] Frontend base: shadcn/ui install, theme, layout shell, API client with cookie credentials, TanStack Query provider.
- [ ] Low-fidelity wireframes: admin dashboard, learner list/detail, booking calendar, course editor, learner portal.
- [ ] Define the permission catalogue and role matrix (§2.4).

**Exit criteria:** decisions log signed off · both apps run locally against Docker Postgres · CI green · wireframes approved.

---

### Phase 1: Foundations
**Duration:** 2 weeks · **Goal:** secure login, RBAC, audit, and a role-based app shell.

**Backend**
- Prisma models: schools, branches, school_settings, users, roles, permissions, user_roles, role_permissions, sessions, password_reset_tokens, invitations, audit_logs.
- Auth module: login, logout, `GET /auth/me`, forgot/reset password (hashed single-use tokens, 30–60 min expiry), accept invitation (set password), Argon2id hashing, timing-safe checks.
- Sessions: DB-backed, HttpOnly/Secure/SameSite=Lax cookie, rolling expiry, **revoke all sessions** on deactivate or admin request, CSRF token.
- RBAC: global auth guard with `@Public()` opt-out; `@Can('permission')` policies; resource-level ownership helpers (`assertLearnerAccess`, `assertInstructorAssignment`).
- Users module: create staff with invitation, assign roles, activate/suspend/deactivate, last-login tracking.
- Audit module: `AuditService.record()` + interceptor; `GET /audit-logs` (admin).
- Throttler on login, forgot-password and reset endpoints.
- Seed script: default school, roles, permissions, one demo user per role.

**Frontend**
- Login, forgot password, reset password, accept invitation pages.
- Authenticated layout with sidebar navigation generated from the user's permissions; separate learner portal layout.
- Users & roles admin screens (list, invite, edit roles, suspend, revoke sessions).
- Audit log viewer (admin).

**Tests:** password hashing, token expiry, permission guard unit tests; e2e for login/logout, forbidden access per role, session revocation, rate limiting.

**Covers:** FR-USER-01…06 · SEC-01, 02, 03, 04, 05, 06, 07, 08, 10 (framework) · §4 roles.
**Exit criteria:** every seeded role can sign in and sees only its navigation; unauthorised API calls return 401/403; admin can invite, suspend and revoke; audit entries are written for account and role changes.

---

### Phase 2: Core learner operations
**Duration:** 2 weeks · **Goal:** register and manage learners end-to-end (workflow 6.1).

**Backend**
- Learners module: create/update/deactivate; auto `learner_no` per school per year; contact, address, DOB, emergency contact; restricted NIC/passport and permit details (`learner.read_sensitive`); status (`LEAD…WITHDRAWN`).
  - **Registration fields follow the school's paper form (client decision, 1 Dec 2026):** full name, name with initials, vehicle classes, personal and office address, telephone, mobile, NIC, date of birth, height, nationality, birth certificate no, existing DL no, district, D.S. office, G.C.E. O/L and A/L, job and registration date. Optional email and "paper reg. no" fields are added.
  - Registration number `YYYY/NNNN`, restarting each year (old paper numbers go in "paper reg. no").
  - Required: full name, name with initials, vehicle classes, address, mobile or telephone, DOB, district, and NIC or birth certificate no.
  - Email is optional; only learners with an email get a portal account.
  - Labels are Sinhala + English. A printable copy of the filled form is available for signing.
  - **Done (1 Dec 2026):** registration, list, detail, edit, status, portal invitation, duplicate check, history, print.
- Licence categories (configurable list, for example A, B1, B, C1, …) and learner ↔ category. **Done:** the 13 Sri Lankan DMT classes are seeded.
- **Duplicate detection:** on create, search by NIC, phone, email and fuzzy name + DOB (pg_trgm); return likely matches for staff review before saving.
- Learner documents: signed upload to a private bucket, MIME/size validation (magic bytes), status (pending/verified/rejected), signed download URL with a short TTL.
- Packages: CRUD (name, description, fee, theory hours, practical hours, validity days, categories, active flag).
- Learner packages: assign (snapshot of terms), change through an authorised flow with an audit record; tracks included vs consumed hours (consumption filled in Phase 3).
- Portal account: create user + invitation linked to the learner.
- Staff profiles for non-instructor staff.
- Learner timeline endpoint (`GET /learners/:id/timeline`) aggregating events; extended as later phases add data.

**Frontend**
- Learner list: search, filters (status, category, package, date), pagination.
- Registration wizard: search existing → details → category & package → documents → portal invite.
- Learner detail tabs: Profile · Documents · Package · Timeline (later: Bookings, Payments, Courses, Exams).
- Package management screens.
- Learner portal: **My Profile** (view and edit allowed fields).

**Tests:** learner number uniqueness under concurrency, duplicate detection, sensitive-field masking per role, **IDOR** (learner A cannot fetch learner B), upload type rejection.

**Covers:** FR-LEARN-01…08 · FR-PACK-01, 02, 04 (03 completed in Phase 3) · SEC-09 (documents) · SEC-13.
**Exit criteria:** receptionist registers a learner with a package and documents, the learner receives an invite and signs into the portal to see their profile; duplicates are flagged.

---

### Phase 3: Scheduling operations
**Duration:** 3 weeks · **Goal:** conflict-free bookings visible to staff, instructors and learners (workflow 6.2, §8.2).

> **Status (1 Dec 2026): built.**
> - **Client answers:** 30-minute lessons, one learner per instructor (theory is video in Phase 4), opening hours assumed 08:00–17:00 Mon–Sat (a setting), no cancellation penalty, and the owner is both School Admin and the only instructor.
> - **Built:** instructors (classes, weekly hours, leave), vehicles (status, expiry warnings, maintenance log), the free-time finder, and booking / reschedule (reason required) / cancel.
> - **Overlap protection:** PostgreSQL exclusion constraints stop an instructor, vehicle or learner being double-booked, and a test checks that only one of two simultaneous bookings succeeds.
> - **Attendance and feedback:** present/late/absent, minutes driven, and 1–5 skill ratings.
> - **Screens:** week calendar, My lessons, learner lesson history, and the portal's My schedule.
> - **History:** changes are recorded in the audit log instead of a separate `booking_history` table.
> - **Deferred:** hours are not deducted from packages (packages postponed by the client), and notification events are left for Phase 6.

**Backend**
- Instructors: profile linked to user, qualifications/licences with expiry dates, weekly working hours, leave/unavailability, assigned learners.
- Vehicles: registration no., make, model, category, transmission, status (`AVAILABLE…RETIRED`); insurance and revenue licence expiry; maintenance history (type, date, cost, odometer, notes, next due).
- Availability service: for a date/time/duration, return eligible instructors (working hours, not on leave, category match, no overlap) and vehicles (status available, category match, no overlap, no maintenance window).
- Bookings: create practical/theory bookings (learner, instructor, vehicle, type, start, duration, location); **transactional create with exclusion constraints**; reschedule (updates the same booking, history row with reason and actor); cancel (status + reason, record kept); `booking_history` for every change.
- Attendance: mark attended / absent / late / cancelled / no-show; actual duration; completed hours are deducted from `learner_packages` consumed hours.
- Lesson feedback: structured skill ratings (for example steering, parking, observation, road rules) + notes; instructors can only act on their own bookings unless they hold an override permission.
- Domain events (`booking.created/rescheduled/cancelled`) emitted for Phase 6 notifications (in-app notification rows can start here).

**Frontend**
- Booking calendar (day/week/month) with filters: school, instructor, vehicle, learner.
- Booking dialog: learner → type → date/time/duration → available instructors and vehicles → confirm; conflict errors shown inline.
- Reschedule / cancel dialogs with a required reason.
- Instructor workspace: **My Lessons** (today, upcoming), attendance + feedback form, my learners, my timetable.
- Instructor and vehicle management screens, including maintenance log and expiry badges.
- Learner portal: **My Schedule** (upcoming/past, shows cancellations) and **My Attendance**.

**Tests:** **parallel booking test** (two simultaneous requests for the same instructor/time, exactly one succeeds); vehicle under maintenance cannot be booked; instructor on leave is excluded; reschedule shows up in the learner view; instructor cannot mark another instructor's lesson; timezone display.

**Covers:** FR-INS-01…07 · FR-VEH-01…05 (06 reports in Phase 6) · FR-BOOK-01…10 (09 delivery completed in Phase 6) · FR-ATT-01…05 · FR-PACK-03 · §8.2.
**Exit criteria:** staff book, reschedule and cancel without conflicts; the instructor records attendance and feedback; the learner sees an accurate schedule; hours consumed update the package.

---

### Phase 4: Online learning (LMS)
**Duration:** 3 weeks · **Goal:** content managers publish courses; learners study and progress is tracked (workflow 6.3, §7).

> **Status (1 Dec 2026): first version built.**
> - **Client answers:** theory is about 10 pre-recorded videos hosted as **unlisted YouTube** videos and watched inside the portal; no quiz is required to finish a course.
> - **Built:** courses → video lessons (no modules), draft/publish/unpublish/archive, reordering, an audience of all learners or chosen vehicle classes, and lessons marked required or optional.
> - **Progress:** the player reports which seconds were actually played; the server accepts at most 2× the real time that has passed, so skipping ahead doesn't count. A lesson is finished at 90 % watched and resumes where the learner stopped.
> - **Screens:** staff course builder with preview and progress per learner, an "Online learning" card on the learner page, and the portal's My courses and course player.
> - **Deferred:** PDF/file uploads (no storage provider yet), quizzes, and the announcements feed. Unlisted YouTube videos can be watched by anyone who has the link, so they aren't truly private.

**Backend**
- Courses → modules → lessons → materials with `sort_order`; reorder endpoints; status `DRAFT / PUBLISHED / ARCHIVED`; preview mode for staff.
- Lesson fields: title, description, objectives, estimated duration, thumbnail, `is_required`, completion rule.
- Materials: types PDF / VIDEO / LINK / IMAGE; metadata per SRS §11.2 (`storage_provider`, `storage_key`, `mime_type`, `file_size_bytes`, `duration_seconds`, `uploaded_by`, `visibility_status`, `allow_download`, `version`).
- Upload flow: `POST /materials/upload-url` (permission + type/size check → presigned PUT) → client uploads directly → `POST /materials/complete-upload` (verify object exists, sniff type, save metadata). Replacing a file creates a new version and keeps the history.
- Video: provider integration (create video, upload, get playback token) or MP4 in a private bucket for the trial.
- Access: `GET /materials/:id/access` checks enrolment + published status, then returns a short-lived signed URL or playback token.
- Assignment: courses to an individual learner, a package or a licence category; enrolments materialised in `learner_courses` (auto-enrol when a learner gains a package/category).
- Progress rules (§7.4):
  - PDF: "Mark as completed" (unless a quiz is required).
  - Video: heartbeat `POST /videos/:id/progress` every ~15 s with position and watched seconds; completion at ≥ **90 %** watched (configurable); resume from the last position.
  - Quiz: attempts with score, pass threshold, max attempts, attempt date.
  - Course completion = all required lessons complete + mandatory quizzes passed.
- Quizzes: question bank (single/multiple choice, optional image), options, pass mark, attempt limit, shuffle, feedback visibility policy; server-side grading (correct answers are never sent before submission).
- Announcements / "new content" feed; content publication is audited.

**Frontend**
- Content manager: course list, course builder (drag-and-drop modules/lessons/materials), material uploader with progress bar, quiz builder, preview as learner, publish/unpublish, assignment screen.
- Staff: learning progress dashboard per course/learner; "learners needing support" list (inactive or failing quizzes).
- Learner portal: **My Courses**, course page with module/lesson tree and progress bars, in-browser PDF viewer (download only if allowed), embedded video player with resume, quiz taking and results, **My Progress**, "Recently added" feed.

**Tests:** learner opens an unassigned course → 403; unauthorised staff publishes → 403; signed URL expires; video resume restores position; opening a video does not complete it; quiz scoring and retry limits; upload with a spoofed extension is rejected.

**Covers:** FR-LMS-01…18 · §7.4 · §7.6 · §11 · SEC-09 (learning materials).
**Exit criteria:** a content manager builds and publishes the sample "Driving Theory" course (SRS §7.5); an assigned learner studies PDFs/videos, takes quizzes, and sees accurate progress; an unassigned learner is denied.

---

### Phase 5: Finance & examinations
**Duration:** 2 weeks · **Goal:** accurate, auditable money records and exam tracking (workflows 6.4, 6.5).

> **Status (2 Dec 2026): built.**
> - **Client answers:** payments by cash and bank transfer/deposit only; packages and fees aren't decided, so staff type each fee per learner; track the DMT written exam, the DMT trial and the school's mock tests.
> - **Finance:** fees (charges), payments, refunds and voids.
>   - Receipts are numbered `R2026/00001`, restarting each year; numbering is atomic under concurrency.
>   - Each payment form carries an idempotency key, so a double-submit records one payment. A second payment with the same amount and method within 10 minutes asks for confirmation.
>   - Bank transfers need a reference. Refunds and voids are separate adjustment rows, the payment row is never changed, and a payment can be voided only once (enforced in the database).
>   - The balance is always computed. A printable receipt shows the amount in words.
>   - Screens: money received (cash vs bank totals per day or month) and balances due.
> - **Exams:** attempt numbers per exam type and class; the database enforces unique attempt numbers. A second booking is blocked once an exam is passed or one is already scheduled, and results can't be recorded before the exam date.
>   - Readiness checklist: written exam passed, driving lessons, online courses finished, latest mock test, trial passed.
>   - After the last trial is passed, staff are offered "mark learner completed".
> - **Privacy:** finance entries in a learner's history are hidden from staff without `payment.read`. Learners see only their own payments, without staff notes.
> - **Deferred:** a fee list or packages (waiting for the client), instalment plans and allocating payments to specific fees, and server-rendered PDF receipts (the browser prints the receipt instead).

**Backend – Finance**
- Charges: registration fee, package fee (auto-created on package assignment), other approved charges; due dates/instalment plan.
- Payments: amount, method (cash, bank transfer, card terminal, cheque), date, reference, recorded_by; full/partial/instalment; allocation to charges; **transaction + idempotency key**; duplicate warning (same learner, amount and method within N minutes requires confirmation).
- Balance = Σ charges − Σ payments + Σ refunds (computed by query or view, never stored as an editable field).
- Receipts: unique sequential number per school; receipt PDF (server-rendered) downloadable by staff and the learner.
- Refunds / reversals / voids: separate `payment_adjustments` rows with a reason and approver; permission `payment.refund`; originals are never edited or deleted.
- Finance audit on every write.

**Backend – Examinations**
- Exams: type (trial theory, trial practical, official theory, official practical), category, date/time, location, status (`SCHEDULED…CANCELLED`), result, score/notes, attempt number (auto-incremented per type).
- Re-exam scheduling linked to the previous attempt.
- Readiness: school-defined criteria (minimum practical hours, required courses completed, trial exam passed, instructor readiness flag) → readiness indicator per learner.
- Learner completion: staff update learner status to `COMPLETED`; history is retained.

**Frontend**
- Learner detail: **Payments** tab (charges, payments, balance, receipts, refund action for authorised users) and **Exams** tab.
- Record payment dialog, receipt preview/print.
- Finance screens: payments list, outstanding balances list, daily cash summary.
- Exam schedule list/calendar, record result dialog, readiness checklist.
- Learner portal: **My Payments** (charges, history, receipts, balance) and **Examinations**.

**Tests:** balance calculations (unit), double-submit protection, receipt number uniqueness under concurrency, refunds never mutate the original, accountant vs receptionist permissions, learner sees only their own payments, exam attempt history.

**Covers:** FR-PAY-01…08 · FR-EXAM-01…06 · SEC-10 (payments).
**Exit criteria:** staff record charges and payments and issue receipts; balances are correct; refunds are auditable; exams and results are recorded and shown in the portal; readiness is visible.

---

### Phase 6: Reports & notifications
**Duration:** 2 weeks · **Goal:** management insight and timely communication (§13, §14).

> **Status (2 Dec 2026): built.**
> - **Dashboard:** KPI cards (learners in training, lessons today, money received today and this month, amount owed), today's lessons, exams in the next 2 weeks with results still to record, vehicles, and online learning. Each section shows only for staff allowed to see it.
> - **Reports:** lessons, instructors, vehicles, registrations, exams, online learning and money (money needs `report.finance`). Each has a date range, single-series bar charts and tables with CSV download (UTF-8 with BOM so Sinhala works in Excel, and formula injection is blocked).
> - **Notifications:** an in-app bell for staff and learners, plus an email queue (`email_deliveries`).
>   - Failed emails retry after 1, 5, 30 and 120 minutes; after 5 attempts the email is marked failed, and an admin can resend it from Settings → Email log.
>   - Emails still print to the log until a provider is added in Phase 7.
> - **Events:**
>   - Lesson booked, moved or cancelled: to the learner and the instructor.
>   - Lesson feedback, payment received (with receipt link), exam date set and exam result: to the learner.
>   - New course published: to the learners it is for, in-app only.
> - **Scheduled reminders** (`@nestjs/schedule`, every 15 minutes, settings in School settings):
>   - Lessons 24 hours ahead and exams 3 days ahead, to learners.
>   - Vehicle documents, maintenance due and instructor licences 30 days ahead, to staff.
>   - Optional weekly payment reminders.
>   - Dedupe keys make every reminder once-only, even with several API instances. The email worker claims rows with `SKIP LOCKED`.
> - **Deferred:** SMS/WhatsApp, admin-editable templates, PDF report export, and materialised views (not needed at this school's size).

**Backend – Dashboard & reports**
- Dashboard API: total/active/new/completed learners; today's lessons and upcoming bookings; pending payments and outstanding balances (finance permission only); instructor and vehicle availability; enrolment and completion summaries; date-range and branch filters.
- Reports (date filters, role-based visibility, CSV export, PDF where useful):
  - Learners: registrations, active/completed, category/package distribution.
  - Bookings: by day/week/month, cancellations, no-shows, completion.
  - Instructors: assigned hours, completed lessons, attendance, workload, transparent performance metrics.
  - Vehicles: utilisation, downtime, maintenance cost, upcoming expiries.
  - Finance: daily/monthly collections, outstanding, instalments, refunds.
  - Exams: attempts, pass/fail rates, repeats, readiness.
  - LMS: enrolments, lesson completion, video progress, quiz scores, learners needing support.
- Heavy queries use SQL views / indexed aggregates; consider materialised views refreshed by schedule if needed.

**Backend – Notifications**
- `NotificationService` with channels **in-app** and **email** (SMS/WhatsApp adapters later); templates; `notification_deliveries` log with status and retry (exponential backoff via `@nestjs/schedule` worker or a queue).
- Events: invitation & password setup; booking confirmed/rescheduled/cancelled; booking reminder (for example 24 h before); new course/material published; payment recorded/receipt available; exam reminder; learner document expiry (staff); vehicle insurance/licence expiry & maintenance due (staff); outstanding payment reminder (policy-controlled).
- Scheduled jobs (`@nestjs/schedule`, single-instance lock): daily expiry scan, reminders.

**Frontend**
- Admin dashboard with KPI cards, charts and filters.
- Reports section with filters, tables, charts and CSV export.
- Notification bell + list (mark read) for all users; notification settings (admin templates and toggles).

**Tests:** report numbers checked against fixture data; finance reports hidden from non-finance roles; notification created on booking change; failed email is retried and logged.

**Covers:** FR-DASH-01…06 · FR-VEH-06 · FR-INS-07 (metrics) · FR-BOOK-09 · FR-LMS-18 (announcements) · §13 · §14.
**Exit criteria:** the owner sees the agreed dashboard and reports; learners and instructors receive in-app and email notifications for booking changes; expiry reminders reach staff.

---

### Phase 7: Hardening, trial deployment & UAT
**Duration:** 2 weeks · **Goal:** a release candidate on free-tier infrastructure, approved by the client.

**Quality & security**
- [ ] Security test pass: IDOR on every `:id` route, role escalation, CSRF, CORS, rate limits, upload validation, session handling, sensitive-field exposure (SEC-14).
- [ ] Least-privilege DB user and storage keys (SEC-11); secrets only in the platform env (SEC-08).
- [ ] Optional malware scanning for uploaded documents (ClamAV or provider scanning).
- [ ] Performance: indexes reviewed with `EXPLAIN`, pagination everywhere, N+1 checks, image/thumbnail optimisation.
- [ ] Accessibility: keyboard navigation, labels, contrast (axe checks in Playwright).
- [ ] Responsive checks: desktop, tablet, mobile.
- [ ] Playwright E2E suite for every acceptance criterion (§8).
- [ ] Data retention, backup, deletion and access procedures documented with the client (SEC-12).

**Trial deployment (free tier)**
- [ ] Frontend → Vercel; API → Railway/Render; DB → Neon or Prisma Postgres; files → Cloudflare R2; email → free-tier provider.
- [ ] Staging domain, HTTPS, separate env vars, CORS locked to the staging origin.
- [ ] Run migrations via CI deploy step; seed **dummy data** + one test account per role.
- [ ] Scheduled `pg_dump` export (GitHub Action) + **restore drill** documented.
- [ ] Document free-tier limits (sleeping services, storage, bandwidth); no real identity documents on trial.

**Documentation**
- [ ] User guides per role (short, with screenshots).
- [ ] Admin/ops guide: deployment, env vars, backups, restore, adding users.
- [ ] API docs (Swagger) published for the staging environment.

**UAT**
- [ ] Client tests the scripted scenarios; issues tracked and triaged (bug vs change request).
- [ ] Fix round → signed acceptance checklist.

**Exit criteria:** all §8 criteria pass on staging; no open critical/high bugs; restore drill succeeded; client signs off the trial release.

---

### Phase 8: Production launch
**Duration:** 1 week (+ 2–4 weeks of hypercare) · **Goal:** live operations on paid, client-owned infrastructure (SRS §16.3).

1. [ ] Confirm final scope and approval from client feedback.
2. [ ] Choose paid DB (with PITR/backups), API hosting (no sleep), frontend hosting, storage/video plans based on expected usage.
3. [ ] Create production resources in **client-owned accounts**; credentials stored in a password manager.
4. [ ] Configure production secrets, domain, HTTPS, CORS, email domain (SPF/DKIM/DMARC), storage policies.
5. [ ] Take a full trial DB export and verify the backup restores.
6. [ ] Create the production DB and run version-controlled migrations.
7. [ ] Migrate file assets in a controlled way; verify references.
8. [ ] Import approved data; verify record counts, relationships, samples.
9. [ ] Smoke test: login, roles, registration, bookings, LMS, payments, reports.
10. [ ] Enable monitoring (NestJS Observe for API traces/errors, uptime checks), error alerts, scheduled backups.
11. [ ] Switch the production domain; monitor closely after launch.
12. [ ] Set the trial environment read-only, then retire it after the agreed retention period.

**Handover:** ops runbook, support responsibilities (who handles users, content, backups, maintenance), billing ownership, SLA/availability target.

---

## 6. Timeline & milestones

| Phase | Duration | Cumulative | Milestone / demo |
|---|---|---|---|
| 0 Discovery & setup | 1 wk | wk 1 | **M0**: decisions signed, CI green |
| 1 Foundations | 2 wks | wk 3 | **M1 demo**: login & roles |
| 2 Core learner ops | 2 wks | wk 5 | **M2**: learner registration end-to-end |
| 3 Scheduling | 3 wks | wk 8 | **M3 demo**: calendar, conflict-free bookings, learner schedule |
| 4 LMS | 3 wks | wk 11 | **M4 demo**: course publishing & learner study portal |
| 5 Finance & exams | 2 wks | wk 13 | **M5**: payments, receipts, exams |
| 6 Reports & notifications | 2 wks | wk 15 | **M6**: dashboards, reports, emails |
| 7 Hardening & UAT | 2 wks | wk 17 | **M7 demo**: trial release signed off |
| 8 Production launch | 1 wk | wk 18 | **M8**: go-live + hypercare |

Estimates assume one to two full-stack developers. Add a 15–20% buffer for change requests and client feedback cycles.

---

## 7. Testing strategy

| Level | Tooling | Focus |
|---|---|---|
| Unit | Jest (`*.spec.ts` next to the code) | Business rules: balances, progress rules, availability, permission policies, number generators |
| API integration / e2e | Jest + Supertest against a dedicated test Postgres (Docker), reset per suite | Auth, RBAC per role, learner CRUD, booking conflicts, LMS access, payments |
| Database | Migration tests in CI; concurrency tests with parallel requests | Constraints, exclusion constraints, transactions, sequences |
| E2E UI | Playwright (Chromium, Firefox, WebKit; mobile viewport) | Registration, login, booking, course study, schedule view, payment |
| Security | Automated IDOR/role matrix tests + manual review | Unauthorised access, escalation, uploads, rate limits, sessions |
| Accessibility | axe-core in Playwright | Labels, contrast, keyboard |
| Recovery | Manual drill | Backup restore before launch |

### Critical scenarios (SRS §17.2) mapped to phases

| Scenario | Expected result | Phase |
|---|---|---|
| Learner A requests Learner B's profile | 403, no data | 2 |
| Two staff book the same instructor/time | Only one succeeds | 3 |
| Vehicle under maintenance | Cannot be booked | 3 |
| Learner opens an unassigned course | Denied | 4 |
| Unauthorised staff publishes a course | API denies | 4 |
| Learner resumes a partly watched video | Position restored | 4 |
| Staff reschedules a lesson | Learner and instructor see the update and are notified | 3 / 6 |
| Payment entered twice by accident | Duplicate prevented / flagged | 5 |
| Database migration deployed | App reads and writes correctly | 7 |
| Backup restored | Records and relationships verified | 7 |

---

## 8. Acceptance criteria checklist

- [ ] Admin can sign in and manage staff accounts and permissions. *(Phase 1)*
- [ ] Staff can register a learner and give access to the learner portal. *(Phase 2)*
- [ ] Staff can create and publish a course with modules, lessons, PDFs and videos. *(Phase 4)*
- [ ] Only assigned learners can access private learning materials. *(Phase 4)*
- [ ] A learner can sign in and view their profile, courses and learning materials. *(Phases 2, 4)*
- [ ] A learner can view their own confirmed practical/theory schedule. *(Phase 3)*
- [ ] Staff can create, reschedule and cancel bookings without instructor/vehicle conflicts. *(Phase 3)*
- [ ] An instructor can view assigned lessons and record attendance and progress. *(Phase 3)*
- [ ] Staff can record payments and generate receipts; authorised users can view balances. *(Phase 5)*
- [ ] Staff can record examination dates and results. *(Phase 5)*
- [ ] Admin can view the agreed operational reports. *(Phase 6)*
- [ ] Critical actions are logged, unauthorised access is blocked, and backup/restore steps are documented. *(Phases 1, 7)*
- [ ] The client has tested the system and approved the trial release. *(Phase 7)*

---

## 9. Risks & mitigation

| Risk | Impact | Mitigation |
|---|---|---|
| Free-tier service pauses or changes limits | Trial downtime | Use for the trial only; scheduled exports; document limits; move to paid before launch |
| Sensitive learner data exposed | Privacy and reputational harm | Private storage, least privilege, IDOR test suite, HTTPS, dummy data on the trial |
| Booking race conditions | Double-booked instructor/vehicle | DB exclusion constraints + transactional writes + concurrency tests |
| Video bandwidth costs | Unexpected bills / slow playback | Dedicated video provider, usage monitoring, upload size limits |
| Unclear completion rules | Misleading progress | Agree PDF/video/quiz rules in Phase 0; make thresholds configurable |
| Scope creep | Delays and cost | MVP focus, change-request log, client approval for new scope |
| Data migration errors | Missing or inconsistent records | Export/import rehearsal, count and relationship checks, rollback plan |
| Unclear operations responsibility | Missed backups / support gaps | Written ownership of billing, backups and support (Phase 8) |
| Very new framework versions (Next 16, Nest 12, Prisma 7) | Outdated examples cause bugs | Read the bundled docs (`node_modules/next/dist/docs`, docs.nestjs.com, Prisma 7 docs); pin versions |
| Prisma lacks native exclusion constraints | Constraint lost in schema drift | Keep the raw SQL in a dedicated migration; test it in CI |
| Timezone mistakes | Wrong lesson times shown | UTC storage, one formatting utility, tests across DST-free and DST zones |

---

## 10. Open decisions to confirm with the client

| # | Question | Recommended default |
|---|---|---|
| 1 | Business structure | One school; data model already supports branches |
| 2 | Learner account creation | Staff-only registration + email invitation |
| 3 | Course assignment | By licence category and package, with individual overrides |
| 4 | Video hosting | Managed streaming service for production; private MP4 in the bucket for the trial |
| 5 | PDF access | Configurable per material (default: view only) |
| 6 | Lesson booking | Staff-only in v1; learner booking requests later |
| 7 | Payments | Cash / bank recording only in v1 |
| 8 | Notifications | In-app + email; SMS/WhatsApp later |
| 9 | Languages | English first; i18n-ready strings for Sinhala/Tamil later |
| 10 | Exams | Manual tracking only |
| 11 | Reports | Confirm the owner's must-have daily/monthly reports in Phase 0 |
| 12 | Trial data | Dummy data only |
| 13 | Hosting ownership | Client owns production accounts, domain and billing |
| 14 | Support | Define in the support agreement before Phase 8 |
| 15 | Video completion threshold | 90% watched |
| 16 | Currency / timezone | LKR / Asia/Colombo |

---

## Appendix A: API endpoints

All under `/api/v1`; every protected route authenticates and enforces resource-level permissions.

| Area | Endpoints | Phase |
|---|---|---|
| Auth | `POST /auth/login` · `POST /auth/logout` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/accept-invitation` · `GET /auth/me` | 1 |
| Users & roles | `GET/POST /users` · `PATCH /users/:id` · `POST /users/:id/suspend` · `POST /users/:id/revoke-sessions` · `GET/POST /roles` · `PATCH /users/:id/roles` | 1 |
| Audit | `GET /audit-logs` | 1 |
| Learners | `GET/POST /learners` · `GET/PATCH /learners/:id` · `POST /learners/check-duplicates` · `GET /learners/:id/timeline` · `POST /learners/:id/invite` | 2 |
| Documents | `POST /learners/:id/documents/upload-url` · `POST /learners/:id/documents` · `GET /documents/:id/access` · `PATCH /documents/:id` | 2 |
| Packages | `GET/POST /packages` · `PATCH /packages/:id` · `POST /learners/:id/packages` · `POST /learner-packages/:id/change` | 2 |
| Instructors | `GET/POST /instructors` · `PATCH /instructors/:id` · `GET /instructors/:id/availability` · `PUT /instructors/:id/working-hours` · `POST /instructors/:id/leave` | 3 |
| Vehicles | `GET/POST /vehicles` · `PATCH /vehicles/:id` · `GET/POST /vehicles/:id/maintenance` | 3 |
| Availability | `GET /availability?start=&duration=&category=` | 3 |
| Bookings | `GET/POST /bookings` · `PATCH /bookings/:id` (reschedule) · `POST /bookings/:id/cancel` · `GET /learners/:id/bookings` · `GET /me/bookings` | 3 |
| Attendance | `POST /bookings/:id/attendance` · `POST /bookings/:id/feedback` | 3 |
| Courses | `GET/POST /courses` · `PATCH /courses/:id` · `POST /courses/:id/publish` · `POST /courses/:id/unpublish` · `POST /courses/:id/assignments` | 4 |
| Modules & lessons | `POST /courses/:id/modules` · `PATCH /modules/:id` · `POST /modules/:id/lessons` · `PATCH /lessons/:id` · `POST /courses/:id/reorder` | 4 |
| Materials | `POST /materials/upload-url` · `POST /materials/complete-upload` · `GET /materials/:id/access` · `PATCH /materials/:id` | 4 |
| Enrolments | `POST /learners/:id/courses` · `GET /learners/:id/courses` · `GET /me/courses` | 4 |
| Progress | `GET /learners/:id/learning-progress` · `POST /lessons/:id/progress` · `POST /videos/:id/progress` | 4 |
| Quizzes | `GET /quizzes/:id` · `POST /quizzes/:id/attempts` · `GET /attempts/:id` · quiz builder CRUD | 4 |
| Charges & payments | `GET/POST /charges` · `GET/POST /payments` · `GET /learners/:id/payments` · `GET /learners/:id/balance` · `POST /payments/:id/refunds` · `POST /payments/:id/void` · `GET /payments/:id/receipt` | 5 |
| Examinations | `GET/POST /examinations` · `PATCH /examinations/:id` · `GET /learners/:id/readiness` | 5 |
| Dashboard & reports | `GET /dashboard` · `GET /reports/overview` · `/reports/learners` · `/reports/bookings` · `/reports/instructors` · `/reports/vehicles` · `/reports/finance` · `/reports/exams` · `/reports/learning` (all `?from=&to=&format=csv`) | 6 |
| Notifications | `GET /notifications` · `PATCH /notifications/:id/read` · `POST /notifications/read-all` · `GET/POST /announcements` | 6 |
| Health | `GET /health` | 0 |

**API rules:** pagination/sort/filter on lists · consistent error envelope · idempotency keys on payment writes · never trust client-sent `learner_id`/`school_id`/role/price · signed uploads to private storage.

---

## Appendix B: Status values

| Entity | Statuses |
|---|---|
| User | `INVITED`, `ACTIVE`, `SUSPENDED`, `DEACTIVATED` |
| Learner | `LEAD`, `REGISTERED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `WITHDRAWN` |
| Booking | `REQUESTED`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `RESCHEDULED`, `NO_SHOW` |
| Vehicle | `AVAILABLE`, `IN_USE`, `MAINTENANCE`, `UNAVAILABLE`, `RETIRED` |
| Payment | `PENDING`, `PAID`, `PARTIALLY_PAID`, `FAILED`, `REFUNDED`, `VOIDED` |
| Course | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| Learning lesson | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| Enrolment | `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `WITHDRAWN` |
| Learning progress | `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED` |
| Examination | `SCHEDULED`, `PASSED`, `FAILED`, `ABSENT`, `RESCHEDULED`, `CANCELLED` |
| Document (added) | `PENDING`, `VERIFIED`, `REJECTED`, `EXPIRED` |
| Notification delivery (added) | `QUEUED`, `SENT`, `FAILED`, `RETRYING` |

---

## Appendix C: Requirement traceability

| Requirement group | IDs | Phase |
|---|---|---|
| Dashboard | FR-DASH-01 … 06 | 6 |
| Learner management | FR-LEARN-01 … 08 | 2 (timeline extended in 3–5) |
| User & staff management | FR-USER-01 … 06 | 1 |
| Instructor management | FR-INS-01 … 06 | 3 |
| Instructor performance | FR-INS-07 | 6 |
| Lessons & schedule | FR-BOOK-01 … 08, 10 | 3 |
| Booking notifications | FR-BOOK-09 | 3 (in-app) / 6 (email) |
| Vehicles | FR-VEH-01 … 05 | 3 |
| Vehicle reports | FR-VEH-06 | 6 |
| Packages | FR-PACK-01, 02, 04 | 2 |
| Package hours consumption | FR-PACK-03 | 3 |
| Payments & finance | FR-PAY-01 … 08 | 5 |
| Attendance & progress | FR-ATT-01 … 05 | 3 |
| Examinations | FR-EXAM-01 … 06 | 5 |
| LMS admin | FR-LMS-01 … 10 | 4 |
| LMS learner | FR-LMS-11 … 17 | 4 |
| LMS announcements | FR-LMS-18 | 4 (feed) / 6 (notifications) |
| Security | SEC-01 … 08 | 1 |
| Security: document & material access | SEC-09 | 2, 4 |
| Security: audit logs | SEC-10 | 1 (framework), applied in 2–5 |
| Security: least privilege, retention, minimisation, IDOR | SEC-11 … 14 | 2 (SEC-13), 7 |
