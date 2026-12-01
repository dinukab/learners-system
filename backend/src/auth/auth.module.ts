import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { InvitationsService } from './invitations.service';
import { AppPasswordResetHandler } from './password-reset.handler';
import { PrismaAuthStore } from './prisma-auth.store';
import { SessionAuth } from './session-auth.provider';

@Module({
  controllers: [AuthController],
  providers: [
    PrismaAuthStore,
    SessionAuth,
    AppPasswordResetHandler,
    InvitationsService,
    AuthService,
  ],
  exports: [InvitationsService],
})
export class AuthModule {}
