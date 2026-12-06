import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Prisma } from '../generated/prisma/client';
import type { CreateVehicle, MaintenanceInput, UpdateVehicle } from './scheduling.schemas';

const vehicleInclude = {
  vehicleClass: { select: { code: true, name: true } },
} satisfies Prisma.VehicleInclude;

type VehicleRow = Prisma.VehicleGetPayload<{ include: typeof vehicleInclude }>;

/** Days before an expiry date when the vehicle shows a warning. */
export const EXPIRY_WARNING_DAYS = 30;

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
  ) {}

  async list(includeRetired = false) {
    const actor = this.auth.requireUser();
    const rows = await this.prisma.vehicle.findMany({
      where: { schoolId: actor.schoolId, deletedAt: null, ...(includeRetired ? {} : { status: { not: 'RETIRED' } }) },
      include: vehicleInclude,
      orderBy: [{ vehicleClass: { sortOrder: 'asc' } }, { registrationNo: 'asc' }],
    });
    return rows.map(toVehicleDto);
  }

  async get(id: string) {
    return toVehicleDto(await this.findInSchool(id));
  }

  async create(input: CreateVehicle) {
    const actor = this.auth.requireUser();
    const vehicleClass = await this.resolveClass(input.vehicleClass);
    await this.assertRegistrationFree(actor.schoolId, input.registrationNo);
    const created = await this.prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.create({
        data: {
          schoolId: actor.schoolId,
          registrationNo: input.registrationNo,
          make: input.make,
          model: input.model,
          year: input.year ?? null,
          vehicleClassId: vehicleClass.id,
          transmission: input.transmission,
          insuranceExpiry: toDate(input.insuranceExpiry),
          revenueLicenceExpiry: toDate(input.revenueLicenceExpiry),
          emissionTestExpiry: toDate(input.emissionTestExpiry),
          notes: input.notes ?? null,
        },
      });
      await this.audit.record(
        {
          action: 'vehicle.created',
          entityType: 'vehicle',
          entityId: vehicle.id,
          after: { ...input },
        },
        tx,
      );
      return vehicle;
    });
    return this.get(created.id);
  }

  async update(id: string, input: UpdateVehicle) {
    const actor = this.auth.requireUser();
    const current = await this.findInSchool(id);
    if (input.registrationNo && input.registrationNo !== current.registrationNo) {
      await this.assertRegistrationFree(actor.schoolId, input.registrationNo, id);
    }
    const vehicleClass = input.vehicleClass ? await this.resolveClass(input.vehicleClass) : null;
    const { vehicleClass: _c, insuranceExpiry, revenueLicenceExpiry, emissionTestExpiry, ...rest } = input;

    await this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id },
        data: {
          ...rest,
          ...(vehicleClass ? { vehicleClassId: vehicleClass.id } : {}),
          ...(insuranceExpiry !== undefined ? { insuranceExpiry: toDate(insuranceExpiry) } : {}),
          ...(revenueLicenceExpiry !== undefined ? { revenueLicenceExpiry: toDate(revenueLicenceExpiry) } : {}),
          ...(emissionTestExpiry !== undefined ? { emissionTestExpiry: toDate(emissionTestExpiry) } : {}),
        },
      });
      await this.audit.record(
        {
          action: input.status && input.status !== current.status ? 'vehicle.status_changed' : 'vehicle.updated',
          entityType: 'vehicle',
          entityId: id,
          before: pick(toVehicleDto(current), Object.keys(input)),
          after: input,
        },
        tx,
      );
    });

    // Future lessons in a vehicle that can no longer be used need a new vehicle.
    const blocked = input.status && input.status !== 'AVAILABLE';
    const upcoming = blocked
      ? await this.prisma.booking.findMany({
          where: { vehicleId: id, status: { in: ['CONFIRMED', 'REQUESTED'] }, startAt: { gte: new Date() } },
          select: { id: true, startAt: true, endAt: true, learner: { select: { nameWithInitials: true } } },
          orderBy: { startAt: 'asc' },
        })
      : [];
    return { vehicle: await this.get(id), upcomingBookings: upcoming };
  }

  async maintenance(id: string) {
    await this.findInSchool(id);
    const rows = await this.prisma.vehicleMaintenance.findMany({
      where: { vehicleId: id },
      orderBy: [{ performedOn: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((m) => ({
      id: m.id,
      type: m.type,
      performedOn: isoDay(m.performedOn),
      costCents: m.costCents,
      odometerKm: m.odometerKm,
      notes: m.notes,
      nextDueOn: isoDay(m.nextDueOn),
      createdAt: m.createdAt,
    }));
  }

  async addMaintenance(id: string, input: MaintenanceInput) {
    const actor = this.auth.requireUser();
    await this.findInSchool(id);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.vehicleMaintenance.create({
        data: {
          vehicleId: id,
          type: input.type,
          performedOn: new Date(input.performedOn),
          costCents: input.costCents ?? null,
          odometerKm: input.odometerKm ?? null,
          notes: input.notes ?? null,
          nextDueOn: toDate(input.nextDueOn),
          createdById: actor.id,
        },
      });
      await this.audit.record(
        { action: 'vehicle.maintenance_added', entityType: 'vehicle', entityId: id, after: { id: row.id, ...input } },
        tx,
      );
    });
    return this.maintenance(id);
  }

  /**
   * Deletes a vehicle. It is hidden everywhere and its registration number can be reused,
   * but past lessons keep showing it. Refused while future lessons still use it.
   */
  async remove(id: string) {
    const current = await this.findInSchool(id);
    const upcoming = await this.prisma.booking.count({
      where: { vehicleId: id, status: { in: ['CONFIRMED', 'REQUESTED'] }, startAt: { gte: new Date() } },
    });
    if (upcoming > 0) {
      throw new ConflictException(
        `${current.registrationNo} has ${upcoming} upcoming lesson${upcoming === 1 ? '' : 's'}. Move them to another vehicle or cancel them first.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({ where: { id }, data: { deletedAt: new Date(), status: 'RETIRED' } });
      await this.audit.record(
        {
          action: 'vehicle.deleted',
          entityType: 'vehicle',
          entityId: id,
          before: { registrationNo: current.registrationNo, make: current.make, model: current.model, status: current.status },
        },
        tx,
      );
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async findInSchool(id: string): Promise<VehicleRow> {
    const actor = this.auth.requireUser();
    const row = await this.prisma.vehicle.findFirst({
      where: { id, schoolId: actor.schoolId, deletedAt: null },
      include: vehicleInclude,
    });
    if (!row) throw new NotFoundException('Vehicle not found');
    return row;
  }

  private async resolveClass(code: string) {
    const vehicleClass = await this.prisma.vehicleClass.findUnique({ where: { code } });
    if (!vehicleClass || !vehicleClass.isActive) throw new BadRequestException(`Unknown vehicle class: ${code}`);
    return vehicleClass;
  }

  private async assertRegistrationFree(schoolId: string, registrationNo: string, excludeId?: string) {
    const found = await this.prisma.vehicle.findFirst({
      where: { schoolId, registrationNo, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    if (found) throw new ConflictException(`A vehicle with registration ${registrationNo} already exists`);
  }
}

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

function isoDay(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function pick(source: object, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, (source as Record<string, unknown>)[k]]));
}

/** Expiry dates within EXPIRY_WARNING_DAYS (or past) for a vehicle. */
function expiryWarnings(v: VehicleRow) {
  const soon = Date.now() + EXPIRY_WARNING_DAYS * 24 * 3600 * 1000;
  const items: { kind: string; date: string; expired: boolean }[] = [];
  const check = (kind: string, date: Date | null) => {
    if (date && date.getTime() <= soon) {
      items.push({ kind, date: isoDay(date)!, expired: date.getTime() < Date.now() - 24 * 3600 * 1000 });
    }
  };
  check('Insurance', v.insuranceExpiry);
  check('Revenue licence', v.revenueLicenceExpiry);
  check('Emission test', v.emissionTestExpiry);
  return items;
}

export function toVehicleDto(v: VehicleRow) {
  return {
    id: v.id,
    registrationNo: v.registrationNo,
    make: v.make,
    model: v.model,
    year: v.year,
    vehicleClass: v.vehicleClass,
    transmission: v.transmission,
    status: v.status,
    insuranceExpiry: isoDay(v.insuranceExpiry),
    revenueLicenceExpiry: isoDay(v.revenueLicenceExpiry),
    emissionTestExpiry: isoDay(v.emissionTestExpiry),
    notes: v.notes,
    warnings: expiryWarnings(v),
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  };
}
