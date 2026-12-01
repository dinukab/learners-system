import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from './require-permission.decorator';
import { RolesService } from './roles.service';
import {
  createRoleSchema,
  updateRoleSchema,
  type CreateRole,
  type UpdateRole,
} from './roles.schemas';

const uuid = z.uuid();

@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermission('role.read')
  permissions() {
    return this.roles.listPermissions();
  }

  @Get('roles')
  @RequirePermission('role.read')
  list() {
    return this.roles.list();
  }

  @Post('roles')
  @RequirePermission('role.manage')
  create(@Body({ schema: createRoleSchema }) body: CreateRole) {
    return this.roles.create(body);
  }

  @Patch('roles/:id')
  @RequirePermission('role.manage')
  update(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: updateRoleSchema }) body: UpdateRole,
  ) {
    return this.roles.update(id, body);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @RequirePermission('role.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.roles.remove(id);
  }
}
