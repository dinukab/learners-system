// Checks the SMTP settings in backend/.env and sends one test email to SMTP_USER
// (yourself). Run `npm run build` first, then: npm run mail:test
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { SmtpTransport } from '@nestjs/mail';

const env = { ...parse(readFileSync(new URL('../.env', import.meta.url))), ...process.env };
const { SMTP_HOST = 'smtp.gmail.com', SMTP_USER, SMTP_PASS } = env;
const port = Number(env.SMTP_PORT ?? 465);
if (!SMTP_USER || !SMTP_PASS) {
  console.error('Set SMTP_USER and SMTP_PASS in backend/.env first.');
  process.exit(1);
}

const transport = new SmtpTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
try {
  await transport.verify();
  console.log(`✔ Signed in to ${SMTP_HOST}:${port}`);
} catch (error) {
  console.error(`✘ Could not sign in to ${SMTP_HOST}:${port}: ${error.message}`);
  process.exit(1);
} finally {
  await transport.close();
}

// Send through the real app code path (MailService), so MAIL_FROM is checked too.
process.env.MAIL_DRIVER = 'smtp';
process.env.JOBS_ENABLED = 'false';
const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../dist/app.module.js');
const { MailService } = await import('../dist/mail/mail.service.js');
for (const [k, v] of Object.entries(parse(readFileSync(new URL('../.env', import.meta.url))))) process.env[k] ??= v;
process.env.MAIL_DRIVER = 'smtp';
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  await app.get(MailService).send({
    to: SMTP_USER,
    subject: 'Driving School: test email',
    text: 'If you can read this, the system can send email through this account.',
  });
  console.log(`✔ Test email sent to ${SMTP_USER}. Check the inbox (and spam).`);
} finally {
  await app.close();
}
