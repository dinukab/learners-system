import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ObserveInstrument } from './observe';
import { configureApp } from './app.setup';

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    logger: new ConsoleLogger({
      json: isProduction,
      redact: ['password', 'currentPassword', 'newPassword', 'token', 'cookie'],
    }),
  });
  configureApp(app);
  app.enableShutdownHooks();

  if (!isProduction) {
    const config = new DocumentBuilder()
      .setTitle('Driving School API')
      .setDescription('Driving School Management & Online Learning Platform')
      .setVersion('1.0')
      .addCookieAuth('__Host-sid')
      .build();
    // Served at /api/docs (and /api/docs-json) in development only.
    SwaggerModule.setup('api/docs', app, () =>
      SwaggerModule.createDocument(app, config),
    );
  }

  await app.listen(process.env.PORT ?? 4000);
}
void bootstrap();
