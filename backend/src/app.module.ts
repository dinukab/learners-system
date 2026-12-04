import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ObserveModule } from './observe';
import { validateEnv, type Env } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { MailModule } from './mail/mail.module';
import { AuditModule } from './audit/audit.module';
import { RateLimitModule } from './rate-limit.module';
import { AuthModule } from './auth/auth.module';
import { RbacModule } from './rbac/rbac.module';
import { UsersModule } from './users/users.module';
import { LearnersModule } from './learners/learners.module';
import { SchedulingModule } from './scheduling/scheduling.module';
import { LearningModule } from './learning/learning.module';
import { FinanceModule } from './finance/finance.module';
import { ExamsModule } from './exams/exams.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { SchoolsModule } from './schools/schools.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    // Traces, errors and metrics (NestJS Observe); sends nothing until linked.
    ObserveModule.forRoot({
      enabled:
        process.env.NODE_ENV === 'production' && !!process.env.OBSERVE_APP_KEY,
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'api',
      http: {
        ignore: ['/health', '/ready'],
        getUserId: (req: { user?: { id: string } }) =>
          String(req.user?.id ?? 'anonymous'),
      },
    }),
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    MailModule,
    // Order matters: authentication's guard sets the user, then authorization
    // and the rate limiter read it.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const frontend = new URL(config.get('FRONTEND_URL', { infer: true }));
        return {
          session: {
            absoluteTtl: config.get('SESSION_ABSOLUTE_TTL', { infer: true }),
            idleTtl: config.get('SESSION_IDLE_TTL', { infer: true }),
            trustedOrigins: [frontend.origin],
            metadata: (req) => ({
              userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
              ip: req.ip,
            }),
          },
          passwordReset: {
            url: `${frontend.origin}/auth/reset-password`,
            ttl: '1h',
          },
        };
      },
    }),
    AuthorizationModule.forRoot(),
    RateLimitModule,
    AuditModule,
    NotificationsModule,
    AuthModule,
    RbacModule,
    UsersModule,
    LearnersModule,
    SchedulingModule,
    LearningModule,
    FinanceModule,
    ExamsModule,
    ReportsModule,
    SchoolsModule,
    HealthModule,
  ],
})
export class AppModule {}
