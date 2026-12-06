import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import type { Env } from '../config/env';
import './network';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        // Opening a connection (TCP + TLS + auth) costs several round trips
        // (~2 s to a distant region), so keep connections open instead of
        // dropping them after pg's default 10 s idle.
        min: 2,
        max: 10,
        idleTimeoutMillis: 10 * 60_000,
        keepAlive: true,
        connectionTimeoutMillis: 15_000,
      }),
      // The database may be far away (Neon in another region): a booking's
      // checks take ~10 round trips, so allow more than the 5 s default.
      transactionOptions: { maxWait: 10_000, timeout: 20_000 },
      // LOG_QUERIES=1 prints every SQL query (diagnosing slow pages).
      log: process.env.LOG_QUERIES ? ['query'] : [],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
