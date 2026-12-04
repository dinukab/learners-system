import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HttpErrorFilter } from './common/http-error.filter';
import { requestContextMiddleware } from './common/request-context';

/** HTTP setup shared by main.ts and the e2e tests, so tests run the real thing. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  // Proxies in front of the API: Next.js in dev; Vercel's rewrite + Railway's edge on the trial.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(requestContextMiddleware);

  const frontendOrigin = new URL(
    process.env.FRONTEND_URL ?? 'http://localhost:3000',
  ).origin;
  // Refuse cross-site state-changing requests (SEC-06) and set helmet-style headers.
  app.enableCsrfProtection({ trustedOrigins: [frontendOrigin] });
  app.useSecurityHeaders();

  // The browser talks to the Next.js origin, which proxies /api to this API;
  // CORS only allows that origin.
  app.enableCors({ origin: [frontendOrigin], credentials: true });

  app.setGlobalPrefix('api/v1', { exclude: ['health', 'ready'] });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new HttpErrorFilter());
  return app;
}
