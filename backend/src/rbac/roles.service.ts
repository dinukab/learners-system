import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PERMISSIONS, ROLE_KEYS, type PermissionKey } from './permissions';
import type { CreateRole, UpdateRole } from './roles.schemas';

const roleInclude = {
  permissions: { include: { permission: true } },
  _count: { select: { users: true } },
} as const;

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
  ) {}

  listPermissions() {
    return Object.entries(PERMISSIONS).map(([key, [group, description]]) => ({
      key,
      group,
      description,
    }));
  }

  async list() {
    const roles = await this.prisma.role.findMany({
      include: roleInclude,
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map(toRoleDto);
  }

  async create(input: CreateRole) {
    const permissions = await this.permissionIds(input.permissions);
    const exists = await this.prisma.role.findUnique({ where: { key: input.key } });
    if (exists) throw new ConflictException(`A role with key "${input.key}" already exists`);
    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          key: input.key,
          name: input.name,
          description: input.description,
          isSystem: false,
          permissions: { create: permissions.map((permissionId) => ({ permissionId })) },
        },
        include: roleInclude,
      });
      await this.audit.record(
        {
          action: 'role.created',
          entityType: 'role',
          entityId: created.id,
          after: { key: input.key, name: input.name, permissions: input.permissions },
        },
        tx,
      );
      return created;
    });
    return toRoleDto(role);
  }

  async update(id: string, input: UpdateRole) {
    const role = await this.prisma.role.findUnique({ where: { id }, include: roleInclude });
    if (!role) throw new NotFoundException('Role not found');
    if (role.key === ROLE_KEYS.SUPER_ADMIN) {
      throw new ForbiddenException('The Super Admin role cannot be changed');
    }
    if (role.isSystem && input.name !== undefined && input.name !== role.name) {
      throw new BadRequestException('System roles cannot be renamed');
    }
    this.assertWithinActor(role);
    const permissionIds =
      input.permissions !== undefined ? await this.permissionIds(input.permissions) : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (permissionIds) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
        });
      }
      const saved = await tx.role.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        include: roleInclude,
      });
      await this.audit.record(
        {
          action: 'role.updated',
          entityType: 'role',
          entityId: id,
          before: toRoleDto(role),
          after: toRoleDto(saved),
        },
        tx,
      );
      return saved;
    });
    return toRoleDto(updated);
  }

  async remove(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id }, include: roleInclude });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new BadRequestException('System roles cannot be deleted');
    this.assertWithinActor(role);
    if (role._count.users > 0) {
      throw new ConflictException('Remove this role from all users before deleting it');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(
        { action: 'role.deleted', entityType: 'role', entityId: id, before: toRoleDto(role) },
        tx,
      );
    });
  }

  /** A role holding permissions the actor lacks is above them: they can't edit or delete it. */
  private assertWithinActor(role: { permissions: { permission: { key: string } }[] }) {
    const actor = this.auth.requireUser();
    if (actor.isSuperAdmin) return;
    if (role.permissions.some((p) => !actor.permissions.includes(p.permission.key as PermissionKey))) {
      throw new ForbiddenException('You cannot change a role that has more permissions than you have');
    }
  }

  /** Permission ids for the given keys; the caller cannot grant what they don't hold. */
  private async permissionIds(keys: string[]): Promise<string[]> {
    const actor = this.auth.requireUser();
    if (!actor.isSuperAdmin) {
      const missing = keys.filter((k) => !actor.permissions.includes(k as PermissionKey));
      if (missing.length > 0) {
        throw new ForbiddenException(
          `You cannot grant permissions you do not have: ${missing.join(', ')}`,
        );
      }
    }
    const rows = await this.prisma.permission.findMany({
      where: { key: { in: keys } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
}

function toRoleDto(role: {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: { permission: { key: string } }[];
  _count: { users: number };
}) {
  return {
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: role.permissions.map((p) => p.permission.key).sort(),
    userCount: role._count.users,
  };
}
