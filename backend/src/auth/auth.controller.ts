import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthService } from './auth.service';
import type { AuthUser } from './auth-user';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  portalLinkSchema,
  resetPasswordSchema,
  type ChangePassword,
  type Login,
} from './auth.schemas';

/** Sign-in endpoints are limited per IP to slow down password guessing (SEC-07). */
const STRICT = { default: { limit: 10, ttl: 60_000 } };
const EMAIL_SENDING = { default: { limit: 5, ttl: 15 * 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle(STRICT)
  login(@Body({ schema: loginSchema }) body: Login) {
    return this.authService.login(body.email, body.password);
  }

  @Post('logout')
  @HttpCode(204)
  @Can.Anyone()
  async logout(@CurrentUser() user: AuthUser) {
    await this.authService.logout(user);
  }

  @Get('me')
  @Can.Anyone()
  me(@CurrentUser('id') userId: string) {
    return this.authService.profile(userId);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @Throttle(EMAIL_SENDING)
  forgotPassword(@Body({ schema: forgotPasswordSchema }) body: { email: string }) {
    this.authService.forgotPassword(body.email);
    return {
      message: 'If an account exists for that email, a reset link has been sent.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  @Throttle(STRICT)
  async resetPassword(
    @Body({ schema: resetPasswordSchema }) body: { token: string; password: string },
  ) {
    await this.authService.resetPassword(body.token, body.password);
  }

  @Public()
  @Get('invitation')
  @Throttle(STRICT)
  invitation(@Query('token', { schema: z.string().min(10).max(200) }) token: string) {
    return this.authService.getInvitation(token);
  }

  @Public()
  @Post('accept-invitation')
  @HttpCode(200)
  @Throttle(STRICT)
  acceptInvitation(
    @Body({ schema: acceptInvitationSchema }) body: { token: string; password: string },
  ) {
    return this.authService.acceptInvitation(body.token, body.password);
  }

  /** A learner opens their WhatsApp portal link: signs them in, no password. */
  @Public()
  @Post('portal-link')
  @HttpCode(200)
  @Throttle(STRICT)
  portalLink(@Body({ schema: portalLinkSchema }) body: { token: string }) {
    return this.authService.signInWithPortalLink(body.token);
  }

  @Post('change-password')
  @HttpCode(204)
  @Can.Anyone()
  @Throttle(STRICT)
  async changePassword(@Body({ schema: changePasswordSchema }) body: ChangePassword) {
    await this.authService.changePassword(body.currentPassword, body.newPassword);
  }
}
