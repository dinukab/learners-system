import { z } from 'zod';

/** Environment variables, validated once at startup (ConfigModule). */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  /** Public origin of the Next.js app, e.g. http://localhost:3000. Used for links in emails and CSRF trust. */
  FRONTEND_URL: z.url().default('http://localhost:3000'),
  /** "console" prints emails to the log (development); "smtp" sends them (SMTP_* below). */
  MAIL_DRIVER: z.enum(['console', 'smtp']).default('console'),
  MAIL_FROM: z.string().default('Driving School <no-reply@localhost>'),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().optional(),
  /** Gmail: an app password (Google Account → Security → App passwords), never the account password. */
  SMTP_PASS: z.string().optional(),
  /**
   * Proxies in front of the API that add X-Forwarded-For. 1 locally (Next.js);
   * 2 on the trial (Vercel's rewrite, then Railway's edge), so rate limits see
   * the real client IP.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  INVITATION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  SESSION_ABSOLUTE_TTL: z.string().default('7d'),
  SESSION_IDLE_TTL: z.string().default('1d'),
  /** Runs reminder and email-sending jobs. Tests turn it off and call the jobs directly. */
  JOBS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  OBSERVE_APP_KEY: z.string().optional(),
  OBSERVE_APP_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

const productionChecks = envSchema.superRefine((env, ctx) => {
  if (env.MAIL_DRIVER === 'smtp' && (!env.SMTP_USER || !env.SMTP_PASS)) {
    ctx.addIssue({ code: 'custom', path: ['SMTP_PASS'], message: 'MAIL_DRIVER=smtp needs SMTP_USER and SMTP_PASS' });
  }
  if (env.NODE_ENV === 'production' && !env.FRONTEND_URL.startsWith('https://')) {
    ctx.addIssue({ code: 'custom', path: ['FRONTEND_URL'], message: 'must be https:// in production' });
  }
});

export function validateEnv(config: Record<string, unknown>): Env {
  const result = productionChecks.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${issues}`);
  }
  return result.data;
}
