import { Announcement } from '@prisma/client';
import { AnnouncementRepository } from '../repositories/announcement.repository';
import { ChurchRepository } from '../repositories/church.repository';
import { NotFoundError, ForbiddenError } from '../utils/errors';
import { PaginationParams, PaginatedResponse } from '../types';
import { paginatedResponse, pickFields } from '../utils/helpers';
import { displayCutoff } from '../utils/displayWindow';

/** Content fields that may be set; author and church are fixed by the server. */
const EDITABLE_FIELDS = [
  'title',
  'content',
  'priority',
  'imageUrl',
  'isPublished',
  'publishAt',
  'expiresAt',
] as const;

/** Roles that may edit or delete any announcement in their own church. */
const CHURCH_MODERATOR_ROLES = ['CHURCH_ADMIN', 'PASTOR', 'SUPER_ADMIN'];

/** An app-wide announcement belongs to no church and is shown to every church. */
const isAppWide = (a: Pick<Announcement, 'churchId'>) => a.churchId === null;

export class AnnouncementService {
  private announcementRepository: AnnouncementRepository;
  private churchRepository: ChurchRepository;

  constructor() {
    this.announcementRepository = new AnnouncementRepository();
    this.churchRepository = new ChurchRepository();
  }

  async getAnnouncements(
    churchId: string,
    _userId: string,
    userRole: string,
    params: PaginationParams
  ): Promise<PaginatedResponse<Announcement>> {
    const days = await this.churchRepository.getDisplayDays(churchId);
    const visibility = {
      includeUnpublished: CHURCH_MODERATOR_ROLES.includes(userRole),
      includeGlobalDrafts: userRole === 'SUPER_ADMIN',
      createdAfter: displayCutoff(days.announcement),
    };

    const announcements = await this.announcementRepository.findByChurch(churchId, params, visibility);
    const total = await this.announcementRepository.countByChurch(churchId, visibility);

    return paginatedResponse(announcements, params, total);
  }

  async getAnnouncementById(id: string, churchId: string, userRole?: string): Promise<Announcement> {
    const announcement = await this.announcementRepository.findById(id);

    if (!announcement) {
      throw new NotFoundError('Announcement not found');
    }

    if (isAppWide(announcement)) {
      // Every church may read an app-wide announcement once it is published;
      // until then it is a super admin's draft.
      if (!announcement.isPublished && userRole !== 'SUPER_ADMIN') {
        throw new NotFoundError('Announcement not found');
      }
      return announcement;
    }

    if (announcement.churchId !== churchId) {
      throw new ForbiddenError('Access denied');
    }

    return announcement;
  }

  /**
   * Creates an announcement. A super admin's announcement is app-wide (shown
   * to every church); anyone else's belongs to their own church.
   */
  async createAnnouncement(
    data: {
      title: string;
      content: string;
      priority?: string;
      imageUrl?: string;
      isPublished?: boolean;
      publishAt?: Date;
      expiresAt?: Date;
    },
    authorId: string,
    churchId: string,
    userRole?: string
  ): Promise<Announcement> {
    return this.announcementRepository.create({
      ...pickFields(data, EDITABLE_FIELDS),
      authorId,
      churchId: userRole === 'SUPER_ADMIN' ? null : churchId,
    });
  }

  /** App-wide announcements only a super admin may change; church ones follow author-or-moderator. */
  private canModify(announcement: Announcement, userId: string, userRole: string): boolean {
    if (isAppWide(announcement)) return userRole === 'SUPER_ADMIN';
    return announcement.authorId === userId || CHURCH_MODERATOR_ROLES.includes(userRole);
  }

  async updateAnnouncement(
    id: string,
    data: Partial<Announcement>,
    userId: string,
    userRole: string,
    churchId: string
  ): Promise<Announcement> {
    // getAnnouncementById throws if the announcement is missing or not visible
    const announcement = await this.getAnnouncementById(id, churchId, userRole);

    if (!this.canModify(announcement, userId, userRole)) {
      throw new ForbiddenError('You do not have permission to edit this announcement');
    }

    return this.announcementRepository.update(id, pickFields(data, EDITABLE_FIELDS));
  }

  async deleteAnnouncement(
    id: string,
    userId: string,
    userRole: string,
    churchId: string
  ): Promise<void> {
    const announcement = await this.getAnnouncementById(id, churchId, userRole);

    if (!this.canModify(announcement, userId, userRole)) {
      throw new ForbiddenError('You do not have permission to delete this announcement');
    }

    await this.announcementRepository.delete(id);
  }
}
