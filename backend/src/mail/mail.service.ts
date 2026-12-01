import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends email. In development (`MAIL_DRIVER=console`) the message, links
 * included, is printed to the backend log instead. A real provider is
 * added at trial deployment (Phase 7).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  async send(message: MailMessage): Promise<void> {
    const from = this.config.get('MAIL_FROM', { infer: true });
    const driver = this.config.get('MAIL_DRIVER', { infer: true });
    if (driver === 'console') {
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
  }
}
