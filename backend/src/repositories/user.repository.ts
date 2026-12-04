import { User, Prisma, UserRole } from '@prisma/client';
import prisma from '../config/database';
import { BaseRepository } from './base.repository';
import { PaginationParams } from '../types';

const memberSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  avatarUrl: true,
  role: true,
  isActive: true,
  createdAt: true,
} as const;

type MemberView = Prisma.UserGetPayload<{ select: typeof memberSelect }>;

/** Optional filters for the church members list. */
export interface MemberFilters {
  /** Case-insensitive match on first name, last name or email. */
  search?: string;
  role?: string;
}

const memberWhere = (churchId: string, { search, role }: MemberFilters): Prisma.UserWhereInput => ({
  churchId,
  ...(role ? { role: role as UserRole } : {}),
  ...(search
    ? {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {}),
});

export class UserRepository extends BaseRepository<User> {
  constructor() {
    super(prisma.user);
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { email },
      include: { church: true },
    });
  }

  /** Active members of a church who have a birthday set. Only the fields the birthdays list needs. */
  async findBirthdayMembers(churchId: string) {
    return prisma.user.findMany({
      where: { churchId, isActive: true, birthDate: { not: null } },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true, birthDate: true },
    });
  }

  async findByChurch(
    churchId: string,
    params?: PaginationParams,
    filters: MemberFilters = {}
  ): Promise<MemberView[]> {
    const { page = 1, limit = 10, sortBy = 'createdAt', sortOrder = 'desc' } = params || {};

    return prisma.user.findMany({
      where: memberWhere(churchId, filters),
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [sortBy]: sortOrder as 'asc' | 'desc' },
      select: memberSelect,
    });
  }

  async updateLastLogin(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  async countByChurch(churchId: string, filters: MemberFilters = {}): Promise<number> {
    return prisma.user.count({ where: memberWhere(churchId, filters) });
  }

  async countByRole(churchId: string, role: string): Promise<number> {
    return prisma.user.count({ where: { churchId, role: role as any } });
  }
}