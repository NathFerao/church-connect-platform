import { PrayerRequest, Prayer, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { BaseRepository } from './base.repository';
import { PaginationParams } from '../types';

export class PrayerRequestRepository extends BaseRepository<PrayerRequest> {
  constructor() {
    super(prisma.prayerRequest);
  }

  /** Where clause shared by the list and its count, so pagination adds up. */
  visibleWhere(churchId: string, userId: string, createdAfter: Date | null): Prisma.PrayerRequestWhereInput {
    return {
      churchId,
      OR: [
        { isPrivate: false },
        { requesterId: userId },
      ],
      ...(createdAfter && { createdAt: { gte: createdAfter } }),
    };
  }

  async findByChurch(
    churchId: string,
    userId: string,
    params?: PaginationParams,
    createdAfter: Date | null = null
  ) {
    const { page = 1, limit = 10, sortBy = 'createdAt', sortOrder = 'desc' } = params || {};

    return prisma.prayerRequest.findMany({
      where: this.visibleWhere(churchId, userId, createdAfter),
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [sortBy]: sortOrder as 'asc' | 'desc' },
      include: {
        requester: {
          select: { id: true, firstName: true, lastName: true, avatarUrl: true },
        },
        _count: { select: { prayers: true, comments: true } },
        // The current user's own prayer, if any (used for hasPrayed)
        prayers: { where: { userId }, select: { id: true } },
      },
    });
  }

  async addPrayer(prayerRequestId: string, userId: string): Promise<Prayer> {
    return prisma.prayer.create({ data: { prayerRequestId, userId } });
  }

  /** Returns false when the user had not prayed for this request. */
  async removePrayer(prayerRequestId: string, userId: string): Promise<boolean> {
    const { count } = await prisma.prayer.deleteMany({
      where: { prayerRequestId, userId },
    });
    return count > 0;
  }

  async hasPrayed(prayerRequestId: string, userId: string): Promise<boolean> {
    const prayer = await prisma.prayer.findUnique({
      where: {
        prayerRequestId_userId: { prayerRequestId, userId },
      },
    });
    return !!prayer;
  }
}