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
  /** "console" prints emails to the log (development); "smtp" is added at trial deployment. */
  MAIL_DRIVER: z.enum(['console']).default('console'),
  MAIL_FROM: z.string().default('Driving School <no-reply@localhost>'),
  INVITATION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  SESSION_ABSOLUTE_TTL: z.string().default('7d'),
  SESSION_IDLE_TTL: z.string().default('1d'),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  OBSERVE_APP_KEY: z.string().optional(),
  OBSERVE_APP_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${issues}`);
  }
  return result.data;
}
