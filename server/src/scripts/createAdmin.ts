import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const email = (process.env.ADMIN_EMAIL || (await rl.question('Admin email: '))).trim().toLowerCase();
    const fullName = (process.env.ADMIN_NAME || (await rl.question('Admin full name: '))).trim();
    const password = process.env.ADMIN_PASSWORD || (await rl.question('Admin password (min 12 chars): '));

    if (!email || !email.includes('@')) {
      throw new Error('Please provide a valid email address.');
    }
    if (!fullName) {
      throw new Error('Please provide a full name.');
    }
    if (!password || password.length < 12) {
      throw new Error('Password must be at least 12 characters long.');
    }

    const adminRole = await prisma.role.findUnique({ where: { name: 'admin' } });
    if (!adminRole) {
      throw new Error('Role "admin" not found. Run `npm run db:seed` first.');
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const mustChangePassword = process.env.MUST_CHANGE_PASSWORD !== 'false';

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        passwordHash,
        fullName,
        roleId: adminRole.id,
        isActive: true,
        mustChangePassword,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      create: {
        email,
        passwordHash,
        fullName,
        roleId: adminRole.id,
        isActive: true,
        mustChangePassword,
      },
      select: { id: true, email: true, fullName: true, mustChangePassword: true, role: { select: { name: true } } },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: 'ADMIN_PROVISIONED',
        entityType: 'user',
        entityId: user.id,
        newValue: { email: user.email, role: user.role.name },
      },
    });

    console.log(`Admin account ready: ${user.email} (${user.role.name})`);
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Failed to create admin:', err.message || err);
  process.exit(1);
});
