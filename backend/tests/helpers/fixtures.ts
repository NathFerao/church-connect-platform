import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Church, User, UserRole } from '@prisma/client';
import app from '../../src/app';
import prisma from '../../src/config/database';

export { prisma };
export const api = () => request(app);

export const PASSWORD = 'Password123!';
// Low bcrypt cost keeps fixtures fast; bcrypt.compare works with any cost.
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

let counter = 0;
const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++counter}`;

/** Empties every table (keeps the migrations table). */
export async function resetDb(): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

export async function createChurch(data: Partial<Church> = {}): Promise<Church> {
  const name = data.name ?? unique('Church');
  return prisma.church.create({
    data: { name, slug: data.slug ?? name.toLowerCase(), ...data } as any,
  });
}

export async function createUser(
  data: Partial<User> & { role?: UserRole; churchId?: string | null } = {}
): Promise<User> {
  return prisma.user.create({
    data: {
      email: data.email ?? `${unique('user')}@example.com`,
      password: PASSWORD_HASH,
      firstName: 'Test',
      lastName: data.role ?? 'MEMBER',
      role: 'MEMBER',
      isActive: true,
      ...data,
    } as any,
  });
}

/** Signs a token the same way the API does. */
export function tokenFor(user: Pick<User, 'id' | 'email' | 'churchId' | 'role'>): string {
  return jwt.sign(
    { userId: user.id, email: user.email, churchId: user.churchId || '', role: user.role },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );
}

export const bearer = (user: Pick<User, 'id' | 'email' | 'churchId' | 'role'>) => ({
  Authorization: `Bearer ${tokenFor(user)}`,
});

/**
 * Two churches with one user per role, a super admin and a user without a church.
 * Most API tests start from this.
 */
export async function createWorld() {
  const churchA = await createChurch({ name: 'Church A', slug: 'church-a' });
  const churchB = await createChurch({ name: 'Church B', slug: 'church-b' });

  const make = (role: UserRole, churchId: string | null, email: string) =>
    createUser({ role, churchId, email });

  return {
    churchA,
    churchB,
    superAdmin: await make('SUPER_ADMIN', churchA.id, 'super@a.test'),
    adminA: await make('CHURCH_ADMIN', churchA.id, 'admin@a.test'),
    pastorA: await make('PASTOR', churchA.id, 'pastor@a.test'),
    leaderA: await make('LEADER', churchA.id, 'leader@a.test'),
    leaderA2: await make('LEADER', churchA.id, 'leader2@a.test'),
    memberA: await make('MEMBER', churchA.id, 'member@a.test'),
    memberA2: await make('MEMBER', churchA.id, 'member2@a.test'),
    adminB: await make('CHURCH_ADMIN', churchB.id, 'admin@b.test'),
    memberB: await make('MEMBER', churchB.id, 'member@b.test'),
    unassigned: await make('MEMBER', null, 'unassigned@x.test'),
  };
}

export type World = Awaited<ReturnType<typeof createWorld>>;

export const NON_EXISTENT_ID = '00000000-0000-4000-8000-000000000000';
