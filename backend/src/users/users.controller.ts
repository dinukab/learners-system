import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { UsersService } from './users.service';
import {
  inviteUserSchema,
  setPasswordSchema,
  listUsersSchema,
  setRolesSchema,
  updateUserSchema,
  type InviteUser,
  type ListUsers,
  type UpdateUser,
} from './users.schemas';

const uuid = z.uuid();

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermission('user.read')
  list(@Query({ schema: listUsersSchema }) query: ListUsers) {
    return this.users.list(query);
  }

  @Get(':id')
  @RequirePermission('user.read')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.users.get(id);
  }

  @Post()
  @RequirePermission('user.manage')
  invite(@Body({ schema: inviteUserSchema }) body: InviteUser) {
    return this.users.invite(body);
  }

  @Patch(':id')
  @RequirePermission('user.manage')
  update(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUser,
  ) {
    return this.users.update(id, body);
  }

  @Put(':id/roles')
  @RequirePermission('role.manage')
  setRoles(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: setRolesSchema }) body: { roles: string[] },
  ) {
    return this.users.setRoles(id, body.roles);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequirePermission('user.manage')
  activate(@Param('id', { schema: uuid }) id: string) {
    return this.users.changeStatus(id, 'activate');
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @RequirePermission('user.manage')
  suspend(@Param('id', { schema: uuid }) id: string) {
    return this.users.changeStatus(id, 'suspend');
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequirePermission('user.manage')
  deactivate(@Param('id', { schema: uuid }) id: string) {
    return this.users.changeStatus(id, 'deactivate');
  }

  @Post(':id/resend-invitation')
  @HttpCode(200)
  @RequirePermission('user.manage')
  resendInvitation(@Param('id', { schema: uuid }) id: string) {
    return this.users.resendInvitation(id);
  }

  /** An admin sets the person's password (no email needed). */
  @Post(':id/password')
  @HttpCode(200)
  @RequirePermission('user.manage')
  setPassword(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: setPasswordSchema }) body: { password: string },
  ) {
    return this.users.setPassword(id, body.password);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('user.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.users.remove(id);
  }

  @Get(':id/sessions')
  @RequirePermission('user.manage')
  sessions(@Param('id', { schema: uuid }) id: string) {
    return this.users.activeSessions(id);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(204)
  @RequirePermission('user.manage')
  async revokeSessions(@Param('id', { schema: uuid }) id: string) {
    await this.users.revokeSessions(id);
  }
}
