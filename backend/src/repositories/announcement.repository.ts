import { Announcement, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { BaseRepository } from './base.repository';
import { PaginationParams } from '../types';

/** Published, live and unexpired: what a non-staff viewer may see. */
const liveWhere = (): Prisma.AnnouncementWhereInput => {
  const now = new Date();
  return {
    isPublished: true,
    AND: [
      { OR: [{ publishAt: { lte: now } }, { publishAt: null }] },
      { OR: [{ expiresAt: { gte: now } }, { expiresAt: null }] },
    ],
  };
};

export interface VisibilityOptions {
  /** Staff of the church also see its drafts, scheduled and expired announcements. */
  includeUnpublished?: boolean;
  /** Only super admins see app-wide drafts; everyone else sees app-wide ones once live. */
  includeGlobalDrafts?: boolean;
}

/**
 * Announcements a viewer may see: their own church's (all of them for staff,
 * otherwise only live ones) plus app-wide ones (churchId null). The list and
 * its count must use the same filter so pagination adds up.
 */
const visibleWhere = (
  churchId: string,
  { includeUnpublished = false, includeGlobalDrafts = false }: VisibilityOptions
): Prisma.AnnouncementWhereInput => ({
  OR: [
    includeUnpublished ? { churchId } : { churchId, ...liveWhere() },
    includeGlobalDrafts ? { churchId: null } : { churchId: null, ...liveWhere() },
  ],
});

export class AnnouncementRepository extends BaseRepository<Announcement> {
  constructor() {
    super(prisma.announcement);
  }

  async findByChurch(
    churchId: string,
    params?: PaginationParams,
    visibility: VisibilityOptions = {}
  ): Promise<Announcement[]> {
    const { page = 1, limit = 10, sortBy = 'createdAt', sortOrder = 'desc' } = params || {};

    return prisma.announcement.findMany({
      where: visibleWhere(churchId, visibility),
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

  async countByChurch(churchId: string, visibility: VisibilityOptions = {}): Promise<number> {
    return prisma.announcement.count({ where: visibleWhere(churchId, visibility) });
  }
}
