import { Testimony, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { BaseRepository } from './base.repository';
import { PaginationParams } from '../types';

/**
 * Who is looking at the list: staff see every testimony; everyone else sees
 * published ones plus their own drafts.
 */
export interface TestimonyViewer {
  userId: string;
  includeUnpublished: boolean;
}

const visibleTo = (churchId: string, viewer: TestimonyViewer): Prisma.TestimonyWhereInput =>
  viewer.includeUnpublished
    ? { churchId }
    : { churchId, OR: [{ isPublished: true }, { authorId: viewer.userId }] };

export class TestimonyRepository extends BaseRepository<Testimony> {
  constructor() {
    super(prisma.testimony);
  }

  async findByChurch(
    churchId: string,
    viewer: TestimonyViewer,
    params?: PaginationParams
  ): Promise<Testimony[]> {
    const { page = 1, limit = 10, sortBy = 'createdAt', sortOrder = 'desc' } = params || {};

    return prisma.testimony.findMany({
      where: visibleTo(churchId, viewer),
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

  async findFeatured(churchId: string): Promise<Testimony[]> {
    return prisma.testimony.findMany({
      where: {
        churchId,
        isPublished: true,
        isFeatured: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        author: {
          select: { id: true, firstName: true, lastName: true, avatarUrl: true },
        },
      },
    });
  }

  async countByChurch(churchId: string, viewer: TestimonyViewer): Promise<number> {
    return prisma.testimony.count({ where: visibleTo(churchId, viewer) });
  }
}
