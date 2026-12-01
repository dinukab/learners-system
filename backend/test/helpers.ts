import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { MailService, type MailMessage } from '../src/mail/mail.service';

export const hasTestDb = !!process.env.TEST_DATABASE_URL;
export const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? 'Password123';

/** Collects emails instead of printing them. */
export class FakeMail {
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage) {
    this.sent.push(message);
  }
  /** The token from the last link sent to `to` whose path contains `path`. */
  lastToken(to: string, path: string): string {
    const message = [...this.sent].reverse().find((m) => m.to === to && m.text.includes(path));
    const match = message?.text.match(/token=([A-Za-z0-9_%-]+)/);
    if (!match) throw new Error(`No ${path} email for ${to}`);
    return decodeURIComponent(match[1]);
  }
}

export async function createTestApp() {
  const mail = new FakeMail();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue(mail)
    // The default scrypt cost is ~0.3 s per hash: too slow for tests.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>());
  await app.init();
  return { app, mail };
}

/**
 * Signs in through the real route and returns the Cookie header to send.
 * (supertest's cookie jar won't send `Secure` cookies over plain HTTP.)
 */
export async function signIn(app: NestExpressApplication, email: string, password = DEMO_PASSWORD) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);
  return cookieFrom(res);
}

export function cookieFrom(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith('__Host-sid='));
  if (!cookie) throw new Error('No session cookie in the response');
  return cookie.split(';')[0];
}
