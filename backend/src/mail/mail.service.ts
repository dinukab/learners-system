import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import type { Env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface MailSendOptions {
  /** `false` when the caller retries on its own (the email queue). Default: a few quick retries. */
  retry?: false;
}

/**
 * Sends email. `MAIL_DRIVER=console` (development) prints the message, links
 * included, to the backend log; `MAIL_DRIVER=smtp` sends it through the SMTP
 * server in SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS (e.g. Gmail with an app
 * password).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly mailer: Mailer,
  ) {}

  async send(message: MailMessage, options: MailSendOptions = {}): Promise<void> {
    if (this.config.get('MAIL_DRIVER', { infer: true }) === 'console') {
      const from = this.config.get('MAIL_FROM', { infer: true });
      this.logger.log(
        [
          '',
          '──────────── EMAIL (console driver) ────────────',
          `From:    ${from}`,
          `To:      ${message.to}`,
          `Subject: ${message.subject}`,
          '',
          message.text,
          '────────────────────────────────────────────────',
        ].join('\n'),
      );
      return;
    }
    await this.mailer.send({
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(options.retry === false ? { retry: false } : {}),
    });
  }
}
