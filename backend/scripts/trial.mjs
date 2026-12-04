// Runs a Prisma command against the TRIAL database from this PC, e.g.
//   npm run trial:migrate   → prisma migrate deploy
//   npm run trial:seed      → roles, school, classes + one demo account per role
// Uses TRIAL_DATABASE_URL / TRIAL_DATABASE_URL_UNPOOLED from backend/.env, or
// DATABASE_URL / DATABASE_URL_UNPOOLED when those are not set (the trial
// database is then the same one local development uses), and TRIAL_SEED_PASSWORD.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';

const file = parse(readFileSync(new URL('../.env', import.meta.url)));
const separate = Boolean(file.TRIAL_DATABASE_URL);
const url = separate ? file.TRIAL_DATABASE_URL : file.DATABASE_URL;
const direct = (separate ? file.TRIAL_DATABASE_URL_UNPOOLED : file.DATABASE_URL_UNPOOLED) || url;
if (!url) {
  console.error('Set TRIAL_DATABASE_URL (or DATABASE_URL) in backend/.env');
  process.exit(1);
}
if (url === file.TEST_DATABASE_URL) {
  console.error('That is the e2e test database (wiped on every test run); refusing.');
  process.exit(1);
}
console.log(`Trial database: ${new URL(url).pathname.slice(1)}${separate ? '' : ' (from DATABASE_URL)'}`);

const commands = {
  migrate: ['prisma', 'migrate', 'deploy'],
  seed: ['prisma', 'db', 'seed'],
  status: ['prisma', 'migrate', 'status'],
};
const args = commands[process.argv[2]];
if (!args) {
  console.error(`Usage: node scripts/trial.mjs ${Object.keys(commands).join('|')}`);
  process.exit(1);
}

const env = {
  ...process.env,
  DATABASE_URL: url,
  DATABASE_URL_UNPOOLED: direct,
  NODE_ENV: 'production',
  SEED_DEMO: 'true',
  SEED_PASSWORD: file.TRIAL_SEED_PASSWORD ?? '',
  SEED_SCHOOL_NAME: file.TRIAL_SCHOOL_NAME ?? process.env.SEED_SCHOOL_NAME ?? '',
};
if (!env.SEED_SCHOOL_NAME) delete env.SEED_SCHOOL_NAME;
const result = spawnSync('npx', args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
