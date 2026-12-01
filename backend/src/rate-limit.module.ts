import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * Imported after AuthenticationModule: global guards run in module order,
 * so `request.user` is set and signed-in users are counted per user.
 */
@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        { ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT ?? 120) },
      ],
      getTracker: (req: Record<string, any>) => {
        const r = req as Request & { user?: { id: string } };
        return r.user ? `user:${r.user.id}` : `ip:${r.ip}`;
      },
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class RateLimitModule {}
