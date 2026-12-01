# Driving School Management & Online Learning Platform

A web-based platform for managing driving school operations (learners, staff, instructors, vehicles, bookings, payments, exams) with an online theory-learning portal for learners.

See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the full plan and phases.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui (Base UI), TanStack Query |
| Backend | NestJS 12, TypeScript, Zod validation, `@nestjs/authentication` (cookie sessions), `@nestjs/authorization` (RBAC) |
| Database | PostgreSQL (Neon), Prisma ORM 7 |
| Tests | Vitest + Supertest (API), ESLint / oxlint |

## Project structure

```text
backend/    NestJS API      → http://localhost:4000  (Swagger: /api/docs)
frontend/   Next.js app     → http://localhost:3000  (proxies /api/* to the API)
docker-compose.yml          optional local Postgres (port 5433)
PROJECT_PLAN.md             plan, phases, requirements traceability
```

The browser only talks to the Next.js origin. Next.js rewrites `/api/*` to the API, so the
HttpOnly session cookie is first-party and CSRF protection stays simple.

## Development setup

Requirements: Node.js 22.12+ and a PostgreSQL database (Neon or `docker compose up -d`).

### 1. Backend

```bash
cd backend
cp .env.example .env          # fill in DATABASE_URL / DATABASE_URL_UNPOOLED
npm install                   # also generates the Prisma client
npm run db:migrate            # apply migrations
npm run db:seed               # roles, permissions, demo school and demo users
npm run start:dev             # http://localhost:4000
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local    # API_URL=http://localhost:4000
npm install
npm run dev                   # http://localhost:3000
```

### Demo accounts (development seed)

All use the password `Password123` (change with `SEED_PASSWORD`).

| Email | Role |
|---|---|
| superadmin@example.com | Super Admin |
| admin@example.com | School Admin / Owner |
| reception@example.com | Receptionist |
| instructor@example.com | Instructor |
| content@example.com | Content Manager |
| accounts@example.com | Accountant |
| learner@example.com | Learner (portal) |

### Emails in development

With `MAIL_DRIVER=console`, invitation and password-reset emails, links included, are printed
in the API's log. Open the link from there.

## Useful commands

| Where | Command | What |
|---|---|---|
| backend | `npm test` | Unit tests |
| backend | `npm run test:e2e` | API end-to-end tests against `TEST_DATABASE_URL` (a separate database) |
| backend | `npm run typecheck` / `npm run lint` | Type and lint checks |
| backend | `npm run db:studio` | Browse the database |
| frontend | `npm run build` / `npm run lint` | Production build and lint |

## Environment variables

Each app has a `.env.example`. Never commit real secrets or database credentials.

## Project status

- Phase 0 (setup): done
- Phase 1 (foundations): sign-in, sessions, invitations, password reset, roles & permissions, staff management, audit log, school settings
- Next: Phase 2, core learner operations
