import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LogMailTransport,
  MailModule as NestMailModule,
  SmtpTransport,
} from '@nestjs/mail';
import type { Env } from '../config/env';
import { MailService } from './mail.service';

@Global()
@Module({
  imports: [
    NestMailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const from = config.get('MAIL_FROM', { infer: true });
        if (config.get('MAIL_DRIVER', { infer: true }) !== 'smtp') {
          // Not used to send (MailService prints to the log itself), but the
          // module needs a transport.
          return { transport: new LogMailTransport(), from };
        }
        const port = config.get('SMTP_PORT', { infer: true });
        return {
          transport: new SmtpTransport({
            host: config.get('SMTP_HOST', { infer: true }),
            port,
            secure: port === 465,
            auth: {
              user: config.get('SMTP_USER', { infer: true }) ?? '',
              pass: config.get('SMTP_PASS', { infer: true }) ?? '',
            },
            pool: true,
          }),
          from,
        };
      },
    }),
  ],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
