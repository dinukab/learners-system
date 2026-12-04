import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { NotificationsService } from './notifications.service';

const uuid = z.uuid();
const emailLogSchema = z.object({ status: z.enum(['PENDING', 'SENT', 'FAILED']).optional() });

@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** The signed-in user's latest notifications (staff and learners). */
  @Get('notifications')
  @Can.Anyone()
  mine() {
    return this.notifications.mine();
  }

  @Get('notifications/unread-count')
  @Can.Anyone()
  unread() {
    return this.notifications.unreadCount();
  }

  @Post('notifications/:id/read')
  @HttpCode(200)
  @Can.Anyone()
  read(@Param('id', { schema: uuid }) id: string) {
    return this.notifications.markRead(id);
  }

  @Post('notifications/read-all')
  @HttpCode(200)
  @Can.Anyone()
  readAll() {
    return this.notifications.markAllRead();
  }

  @Get('email-log')
  @RequirePermission('settings.manage')
  emailLog(@Query({ schema: emailLogSchema }) query: z.infer<typeof emailLogSchema>) {
    return this.notifications.emailLog(query.status);
  }

  @Post('email-log/:id/retry')
  @HttpCode(200)
  @RequirePermission('settings.manage')
  retry(@Param('id', { schema: uuid }) id: string) {
    return this.notifications.retryEmail(id);
  }
}
