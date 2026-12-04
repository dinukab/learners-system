import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from '../auth/auth.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { EmailWorker } from './email-worker';
import { RemindersService } from './reminders.service';

/** Global so feature services can send notifications without importing it. */
@Global()
@Module({
  imports: [AuthModule, ScheduleModule.forRoot()],
  controllers: [NotificationsController],
  providers: [NotificationsService, EmailWorker, RemindersService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
