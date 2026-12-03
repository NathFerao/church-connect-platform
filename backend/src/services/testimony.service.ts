import { Testimony } from '@prisma/client';
import { TestimonyRepository } from '../repositories/testimony.repository';
import { ChurchRepository } from '../repositories/church.repository';
import { NotFoundError, ForbiddenError } from '../utils/errors';
import { PaginationParams, PaginatedResponse } from '../types';
import { paginatedResponse, pickFields } from '../utils/helpers';
import { displayCutoff } from '../utils/displayWindow';

/** Roles that see drafts and can edit, feature or delete any testimony. */
const STAFF_ROLES = ['CHURCH_ADMIN', 'PASTOR', 'SUPER_ADMIN'];

/** Fields the author (or staff) may set. */
const EDITABLE_FIELDS = ['title', 'content', 'category', 'imageUrl', 'videoUrl', 'isPublished'] as const;

export class TestimonyService {
  private testimonyRepository: TestimonyRepository;
  private churchRepository: ChurchRepository;

  constructor() {
    this.testimonyRepository = new TestimonyRepository();
    this.churchRepository = new ChurchRepository();
  }

  async getTestimonies(
    churchId: string,
    userId: string,
    userRole: string,
    params: PaginationParams
  ): Promise<PaginatedResponse<Testimony>> {
    // Staff see every testimony; others see published ones plus their own drafts
    const viewer = { userId, includeUnpublished: STAFF_ROLES.includes(userRole) };
    const days = await this.churchRepository.getDisplayDays(churchId);
    const createdAfter = displayCutoff(days.testimony);

    const testimonies = await this.testimonyRepository.findByChurch(churchId, viewer, params, createdAfter);
    const total = await this.testimonyRepository.countByChurch(churchId, viewer, createdAfter);

    return paginatedResponse(testimonies, params, total);
  }

  async getFeatured(churchId: string): Promise<Testimony[]> {
    const days = await this.churchRepository.getDisplayDays(churchId);
    return this.testimonyRepository.findFeatured(churchId, displayCutoff(days.testimony));
  }

  async getTestimonyById(id: string, churchId: string): Promise<Testimony> {
    const testimony = await this.testimonyRepository.findById(id);

    if (!testimony) {
      throw new NotFoundError('Testimony not found');
    }

    if (testimony.churchId !== churchId) {
      throw new ForbiddenError('Access denied');
    }

    return testimony;
  }

  async createTestimony(
    data: {
      title: string;
      content: string;
      category?: string;
      imageUrl?: string;
      videoUrl?: string;
      isPublished?: boolean;
    },
    authorId: string,
    churchId: string
  ): Promise<Testimony> {
    return this.testimonyRepository.create({
      ...pickFields(data, EDITABLE_FIELDS),
      authorId,
      churchId,
    });
  }

  async updateTestimony(
    id: string,
    data: Partial<Testimony>,
    userId: string,
    userRole: string,
    churchId: string
  ): Promise<Testimony> {
    const testimony = await this.getTestimonyById(id, churchId);

    const isStaff = STAFF_ROLES.includes(userRole);
    const canEdit = testimony!.authorId === userId || isStaff;

    if (!canEdit) {
      throw new ForbiddenError('You do not have permission to edit this testimony');
    }

    // Only staff may feature a testimony; nobody can change author or church
    const allowed = isStaff ? [...EDITABLE_FIELDS, 'isFeatured' as const] : EDITABLE_FIELDS;
    return this.testimonyRepository.update(id, pickFields(data, allowed));
  }

  async deleteTestimony(
    id: string,
    userId: string,
    userRole: string,
    churchId: string
  ): Promise<void> {
    const testimony = await this.getTestimonyById(id, churchId);

    const canDelete =
      testimony!.authorId === userId ||
      ['CHURCH_ADMIN', 'PASTOR', 'SUPER_ADMIN'].includes(userRole);

    if (!canDelete) {
      throw new ForbiddenError('You do not have permission to delete this testimony');
    }

    await this.testimonyRepository.delete(id);
  }
}
