# Deployment & operations guide (trial)

Audience: whoever runs the system (developer / school IT). It covers how the trial site is put together, which settings it needs, and how to back it up and restore it.

## How it fits together

```
Browser ──HTTPS──▶ Vercel (Next.js, frontend/)
                     │  /api/* is rewritten (server-side) to ▼
                     ▼
                  Railway (NestJS API, backend/) ──▶ Neon Postgres (driving_school_trial)
                     │
                     └─▶ Gmail SMTP (emails)
```

- The browser talks only to the Vercel address. Vercel forwards `/api/*` to the API, so the login cookie stays first-party (`__Host-sid`, HttpOnly, Secure, SameSite=Lax).
- The API refuses state-changing requests from any other origin (CSRF) and allows CORS only for `FRONTEND_URL`.
- Database migrations run automatically before each API deploy (`railway.json` → `preDeployCommand`).
- Reminders and the email queue run inside the API process every 15 minutes and every 30 seconds.

## Accounts used

| Service | What | Free-tier notes |
|---|---|---|
| GitHub `dinukab/learners-system` | Source code; pushes to `main` deploy automatically | Actions minutes for the nightly backup |
| Vercel | Frontend, project root `frontend/` | Hobby plan: non-commercial use only. Move to Pro (or the school's own account) before real production |
| Railway | API service, root `backend/` | One-time trial credit, then about $5/month on the Hobby plan. The service does not sleep |
| Neon | Postgres `driving_school_trial` | 0.5 GB storage. Compute suspends after 5 minutes idle, so the first request after a pause takes 1–3 s |
| Gmail | Sends email (the developer's account during the trial) | About 500 emails/day. Replace it with the school's own address or a provider (Brevo, Resend) before launch |

## Environment variables

### API (Railway service variables)

| Variable | Trial value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon **pooled** URL of `driving_school_trial` |
| `DATABASE_URL_UNPOOLED` | Neon **direct** URL (used by migrations) |
| `FRONTEND_URL` | `https://<vercel-project>.vercel.app` (must be https) |
| `TRUST_PROXY_HOPS` | `2` (Vercel rewrite, then Railway's edge) |
| `MAIL_DRIVER` | `smtp` |
| `MAIL_FROM` | `Driving School <the Gmail address>` |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `465` |
| `SMTP_USER` / `SMTP_PASS` | Gmail address / 16-letter **app password** |
| `JOBS_ENABLED` | `true` |
| `SESSION_ABSOLUTE_TTL` / `SESSION_IDLE_TTL` | `7d` / `1d` |
| `THROTTLE_LIMIT` | `120` |
| `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` | optional (NestJS Observe telemetry) |

`PORT` is set by Railway. The API refuses to start if `MAIL_DRIVER=smtp` has no credentials or if `FRONTEND_URL` isn't https in production.

### Frontend (Vercel project variables)

| Variable | Value |
|---|---|
| `API_URL` | `https://<railway-service>.up.railway.app` (server-side only) |

## First-time setup of the trial database

From `backend/` on the developer PC, with `TRIAL_DATABASE_URL`, `TRIAL_DATABASE_URL_UNPOOLED` and `TRIAL_SEED_PASSWORD` set in `backend/.env`:

```bash
npm run trial:migrate   # create the tables
npm run trial:seed      # roles, school, vehicle classes, one demo account per role
```

These scripts never touch `DATABASE_URL` and refuse to run if the two URLs are the same.

The demo accounts are `admin@example.com`, `reception@example.com`, `instructor@example.com`, `content@example.com`, `accounts@example.com`, `learner@example.com` and `superadmin@example.com`. They all use `TRIAL_SEED_PASSWORD`. Change that password, or deactivate the accounts, once the school has its own users.

**No real identity documents (NIC copies, licences) on the trial.** Use dummy learners.

## Deploying a change

1. Run the tests locally: `npm run lint && npm run typecheck && npm test && npm run test:e2e` in `backend/`, then `npm run lint && npm run build` in `frontend/`.
2. Commit and push to `main`. Vercel and Railway both build and deploy.
3. Railway runs `prisma migrate deploy` first. If a migration fails, the old version keeps running.
4. Check `https://<railway-service>.up.railway.app/ready` (it should say `"status":"ok"`) and sign in on the Vercel site.

To roll back, open Railway → Deployments → an older deployment → Redeploy, and Vercel → Deployments → Promote. Database migrations are not rolled back automatically, so write them to be backward compatible.

## Email

- Test the SMTP settings from the PC: `npm run build && npm run mail:test` (sends one email to `SMTP_USER`).
- **Settings → Email log** shows every email. Failures retry after 1, 5, 30 and 120 minutes, then are marked failed. A permanent rejection (unknown address) is marked failed at once. An admin can press "Send again".
- If Google revokes the app password (for example after a password change), emails start failing with an authentication error. Create a new app password and update `SMTP_PASS` in Railway.

## Backups

- `.github/workflows/backup.yml` dumps the trial database every night at 02:00 Sri Lanka time. It encrypts the dump with GPG (AES-256) and keeps it as a GitHub Actions artifact for 30 days.
- It needs two repository secrets: `BACKUP_DATABASE_URL` (the Neon **direct** URL) and `BACKUP_PASSPHRASE` (a long random phrase; keep a copy in a password manager, because without it the backups can't be opened). Until both are set, the job does nothing.
- Run it on demand: GitHub → Actions → Database backup → Run workflow.
- Neon also keeps its own point-in-time history: 1 day on the free plan.

### Restore from a backup (drill)

Restore into a **new, empty** Neon database first (e.g. `driving_school_restore`), never straight over the live one:

```bash
# 1. Download the artifact from GitHub Actions and unzip it.
gpg --decrypt driving-school-YYYYMMDD-HHMM.dump.gpg > backup.dump      # asks for BACKUP_PASSPHRASE
# 2. Restore (PostgreSQL 17 client tools).
pg_restore --no-owner --no-privileges --dbname "postgresql://…/driving_school_restore?sslmode=require" backup.dump
# 3. Check it: row counts of a few tables, sign in against it locally.
```

To switch the live site over, point `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in Railway at the restored database and redeploy.

## Security notes

- Secrets live only in Railway, Vercel and GitHub settings, plus `backend/.env` on the developer PC. `.env` files are git-ignored.
- Passwords use scrypt. Sessions are stored server-side and revocable (Users → deactivate ends them at once).
- Sign-in, forgot-password and the API in general are rate-limited per client IP.
- API docs (Swagger) are served only in development.
