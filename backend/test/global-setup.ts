import { execSync } from 'node:child_process';
import { config } from 'dotenv';

/**
 * Migrates and seeds the TEST database before the e2e run. Refuses to touch
 * DATABASE_URL: e2e tests only ever run against TEST_DATABASE_URL (e.g. a
 * Neon branch or a local Postgres).
 */
export default function setup() {
  config({ quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.warn('\n⚠ TEST_DATABASE_URL is not set: e2e tests are skipped.\n');
    return;
  }
  if (url === process.env.DATABASE_URL || url === process.env.DATABASE_URL_UNPOOLED) {
    throw new Error('TEST_DATABASE_URL must point to a separate database, not DATABASE_URL');
  }
  const env = {
    ...process.env,
    DATABASE_URL: url,
    DATABASE_URL_UNPOOLED: url,
    NODE_ENV: 'test',
  };
  // Non-destructive: applies pending migrations and the idempotent seed.
  // Tests create their own uniquely named records.
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env });
  execSync('npx prisma db seed', { stdio: 'inherit', env });
}
