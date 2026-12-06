/**
 * Seeds permissions, system roles, the default school and (outside
 * production) one demo account per role. Safe to run repeatedly.
 *
 *   npx prisma db seed                 # normal
 *   RESET_ROLES=1 npx prisma db seed   # also reset system roles to their default permissions
 */
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/prisma/network';
import { PrismaClient } from '../src/generated/prisma/client';
import { PERMISSIONS, ROLE_KEYS, SYSTEM_ROLES } from '../src/rbac/permissions';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

/** Sri Lankan driving licence classes (Department of Motor Traffic). */
const VEHICLE_CLASSES: [code: string, name: string, description: string][] = [
  ['A1', 'Light motorcycle', 'Motorcycles up to 100 cc'],
  ['A', 'Motorcycle', 'Motorcycles over 100 cc'],
  ['B1', 'Motor tricycle', 'Three-wheelers and motor tricycle vans'],
  ['B', 'Car / dual purpose', 'Cars and dual purpose vehicles up to 3,500 kg, up to 9 seats'],
  ['C1', 'Light lorry', 'Lorries 3,500 kg to 17,000 kg'],
  ['C', 'Lorry', 'Lorries over 17,000 kg'],
  ['CE', 'Heavy lorry with trailer', 'Class C vehicles with a trailer over 750 kg'],
  ['D1', 'Light bus', 'Buses up to 33 seats'],
  ['D', 'Bus', 'Buses over 33 seats'],
  ['DE', 'Heavy bus with trailer', 'Class D vehicles with a trailer over 750 kg'],
  ['G1', 'Hand tractor', 'Two-wheel (hand) tractors'],
  ['G', 'Land vehicle', 'Agricultural tractors and land vehicles'],
  ['J', 'Special purpose vehicle', 'Construction and other special purpose vehicles'],
];

const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? 'Password123';

const DEMO_USERS = [
  { email: 'superadmin@example.com', firstName: 'Sam', lastName: 'Super', role: ROLE_KEYS.SUPER_ADMIN },
  { email: 'admin@example.com', firstName: 'Ayesha', lastName: 'Owner', role: ROLE_KEYS.SCHOOL_ADMIN },
  { email: 'reception@example.com', firstName: 'Ruwan', lastName: 'Desk', role: ROLE_KEYS.RECEPTIONIST },
  { email: 'instructor@example.com', firstName: 'Ishan', lastName: 'Driver', role: ROLE_KEYS.INSTRUCTOR },
  { email: 'content@example.com', firstName: 'Chamari', lastName: 'Content', role: ROLE_KEYS.CONTENT_MANAGER },
  { email: 'accounts@example.com', firstName: 'Anil', lastName: 'Ledger', role: ROLE_KEYS.ACCOUNTANT },
  { email: 'learner@example.com', firstName: 'Lahiru', lastName: 'Learner', role: ROLE_KEYS.LEARNER },
];

async function main() {
  // 1. Permissions
  for (const [key, [group, description]] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { key },
      update: { group, description },
      create: { key, group, description },
    });
  }
  const permissionIds = new Map(
    (await prisma.permission.findMany()).map((p) => [p.key, p.id]),
  );
  console.log(`✔ ${permissionIds.size} permissions`);

  // 2. System roles: created with defaults; existing ones keep admin edits
  //    (unless RESET_ROLES=1). Super Admin always holds every permission.
  const reset = process.env.RESET_ROLES === '1';
  for (const def of SYSTEM_ROLES) {
    const existing = await prisma.role.findUnique({ where: { key: def.key } });
    const role = await prisma.role.upsert({
      where: { key: def.key },
      update: { name: def.name, description: def.description, isSystem: true },
      create: { key: def.key, name: def.name, description: def.description, isSystem: true },
    });
    if (!existing || reset || def.key === ROLE_KEYS.SUPER_ADMIN) {
      await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.rolePermission.createMany({
        data: def.permissions.map((key) => ({
          roleId: role.id,
          permissionId: permissionIds.get(key)!,
        })),
      });
    }
  }
  console.log(`✔ ${SYSTEM_ROLES.length} system roles${reset ? ' (reset to defaults)' : ''}`);

  // 3. Default school
  const school = await prisma.school.upsert({
    where: { code: 'MAIN' },
    update: {},
    create: {
      code: 'MAIN',
      name: process.env.SEED_SCHOOL_NAME ?? 'Demo Driving School',
      timezone: 'Asia/Colombo',
      currency: 'LKR',
    },
  });
  console.log(`✔ school "${school.name}"`);

  // 4. Vehicle (licence) classes
  for (const [index, [code, name, description]] of VEHICLE_CLASSES.entries()) {
    await prisma.vehicleClass.upsert({
      where: { code },
      update: { name, description, sortOrder: index },
      create: { code, name, description, sortOrder: index },
    });
  }
  console.log(`✔ ${VEHICLE_CLASSES.length} vehicle classes`);

  // 5. Demo users: never in production, except a trial run with SEED_DEMO=true
  //    and its own strong SEED_PASSWORD (the trial site is public).
  if (process.env.NODE_ENV === 'production') {
    if (process.env.SEED_DEMO !== 'true') {
      console.log('• production: demo users skipped');
      return;
    }
    if (!process.env.SEED_PASSWORD || process.env.SEED_PASSWORD.length < 12 || process.env.SEED_PASSWORD === 'Password123') {
      throw new Error('SEED_DEMO=true in production needs a SEED_PASSWORD of 12+ characters (not the default).');
    }
  }
  const trial = process.env.NODE_ENV === 'production';
  const hasher = new PasswordHasher();
  const passwordHash = await hasher.hash(DEMO_PASSWORD);
  for (const demo of DEMO_USERS) {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: demo.role } });
    const user = await prisma.user.upsert({
      where: { email: demo.email },
      // On the trial, existing demo accounts get the trial password too (never the dev default).
      update: trial ? { passwordHash } : {},
      create: {
        schoolId: school.id,
        email: demo.email,
        firstName: demo.firstName,
        lastName: demo.lastName,
        passwordHash,
        status: 'ACTIVE',
      },
    });
    if (trial) await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });
  }
  console.log(`✔ ${DEMO_USERS.length} demo users${process.env.NODE_ENV === 'production' ? '' : ` (password: ${DEMO_PASSWORD})`}`);

  // 6. Demo instructor profile (classes A, B1, B; school opening hours)
  const instructorUser = await prisma.user.findUniqueOrThrow({ where: { email: 'instructor@example.com' } });
  const existingInstructor = await prisma.instructor.findUnique({ where: { userId: instructorUser.id } });
  if (!existingInstructor) {
    const classes = await prisma.vehicleClass.findMany({ where: { code: { in: ['A', 'B1', 'B'] } } });
    await prisma.instructor.create({
      data: {
        schoolId: school.id,
        userId: instructorUser.id,
        vehicleClasses: { create: classes.map((c) => ({ vehicleClassId: c.id })) },
        workingHours: {
          create: school.openDays.map((weekday) => ({
            weekday,
            startMinute: school.openMinute,
            endMinute: school.closeMinute,
          })),
        },
      },
    });
  }
  console.log('✔ demo instructor profile');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
