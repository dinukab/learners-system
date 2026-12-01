import { Module } from '@nestjs/common';
import { PermissionPolicy } from './permission.policy';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';

@Module({
  controllers: [RolesController],
  providers: [PermissionPolicy, RolesService],
  exports: [PermissionPolicy],
})
export class RbacModule {}
