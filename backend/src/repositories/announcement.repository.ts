import { Announcement, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { BaseRepository } from './base.repository';
import { PaginationParams } from '../types';

/**
 * Announcements a viewer may see. Staff see everything; everyone else sees
 * only published ones whose publishAt has passed and that haven't expired.
 * The list and its count must use the same filter so pagination adds up.
 */
const visibleWhere = (churchId: string, includeUnpublished: boolean): Prisma.AnnouncementWhereInput => {
  if (includeUnpublished) return { churchId };

  const now = new Date();
  return {
    churchId,
    isPublished: true,
    AND: [
      { OR: [{ publishAt: { lte: now } }, { publishAt: null }] },
      { OR: [{ expiresAt: { gte: now } }, { expiresAt: null }] },
    ],
  };
};

export class AnnouncementRepository extends BaseRepository<Announcement> {
  constructor() {
    super(prisma.announcement);
  }

  async findByChurch(
    churchId: string,
    params?: PaginationParams,
    includeUnpublished = false
  ): Promise<Announcement[]> {
    const { page = 1, limit = 10, sortBy = 'createdAt', sortOrder = 'desc' } = params || {};

    return prisma.announcement.findMany({
      where: visibleWhere(churchId, includeUnpublished),
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [sortBy]: sortOrder as 'asc' | 'desc' },
      include: {
        author: {
          select: { id: true, firstName: true, lastName: true, avatarUrl: true },
        },
        _count: { select: { comments: true } },
      },
    });
  }

  async countByChurch(churchId: string, includeUnpublished = false): Promise<number> {
    return prisma.announcement.count({ where: visibleWhere(churchId, includeUnpublished) });
  }
}
