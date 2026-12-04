import { config } from 'dotenv';

// Runs in each test worker before the app is imported (ConfigModule reads
// process.env at import time).
config({ quiet: true });
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.MAIL_DRIVER = 'console';
process.env.JOBS_ENABLED = 'false';
