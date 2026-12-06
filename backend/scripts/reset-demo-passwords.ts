// Sets every demo (@example.com) account's password to SEED_PASSWORD (default
// Password123) in the DATABASE_URL database. Development only.
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/prisma/network';
import { PrismaClient } from '../src/generated/prisma/client';

const password = process.env.SEED_PASSWORD ?? 'Password123';
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
async function main() {
  const passwordHash = await new PasswordHasher().hash(password);
  const { count } = await prisma.user.updateMany({
    where: { email: { endsWith: '@example.com' } },
    data: { passwordHash, status: 'ACTIVE' },
  });
  console.log(`✔ ${count} demo accounts now use the password ${password}`);
}
main().finally(() => prisma.$disconnect());
