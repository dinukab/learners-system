// Changes the Super Admin's sign-in email and password in the DATABASE_URL database,
// and signs them out everywhere. The new values come from the environment, so
// they are never saved in the code or the shell history of a script:
//
//   NEW_EMAIL=owner@school.lk NEW_PASSWORD=... npx tsx scripts/set-super-admin.ts
//
// FROM_EMAIL picks the account to change (default: superadmin@example.com).
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/prisma/network';
import { PrismaClient } from '../src/generated/prisma/client';
import { newPasswordSchema } from '../src/auth/auth.schemas';
import { normalizeEmail } from '../src/common/tokens';
import { ROLE_KEYS } from '../src/rbac/permissions';

const from = normalizeEmail(process.env.FROM_EMAIL ?? 'superadmin@example.com');
const email = normalizeEmail(process.env.NEW_EMAIL ?? '');
const password = process.env.NEW_PASSWORD ?? '';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set NEW_EMAIL to a valid email address');
  const check = newPasswordSchema.safeParse(password);
  if (!check.success) throw new Error(`NEW_PASSWORD: ${check.error.issues.map((i) => i.message).join('; ')}`);

  const user = await prisma.user.findUnique({
    where: { email: from },
    select: { id: true, schoolId: true, roles: { select: { role: { select: { key: true } } } } },
  });
  if (!user) throw new Error(`No account with the email ${from}`);
  if (!user.roles.some((r) => r.role.key === ROLE_KEYS.SUPER_ADMIN)) {
    throw new Error(`${from} is not a Super Admin`);
  }
  if (email !== from) {
    const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (taken) throw new Error(`${email} is already used by another account`);
  }

  const passwordHash = await new PasswordHasher().hash(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { email, passwordHash, status: 'ACTIVE' } }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
    prisma.auditLog.create({
      data: {
        schoolId: user.schoolId,
        actorId: user.id,
        action: 'user.super_admin_reset',
        entityType: 'user',
        entityId: user.id,
        before: { email: from },
        after: { email },
      },
    }),
  ]);
  console.log(`✔ Super Admin ${from} → ${email}; password changed, all sessions signed out.`);
}

main()
  .catch((e: unknown) => {
    console.error(`✘ ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
