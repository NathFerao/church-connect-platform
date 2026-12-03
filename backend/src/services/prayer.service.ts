import { PrayerRequest } from '@prisma/client';
import { PrayerRequestRepository } from '../repositories/prayer.repository';
import { ChurchRepository } from '../repositories/church.repository';
import { NotFoundError, ForbiddenError, ConflictError, BadRequestError } from '../utils/errors';
import { PaginationParams, PaginatedResponse } from '../types';
import { paginatedResponse, pickFields } from '../utils/helpers';
import { displayCutoff } from '../utils/displayWindow';

/** Fields the requester may set when creating or editing a request. */
const EDITABLE_FIELDS = ['title', 'description', 'category', 'isAnonymous', 'isPrivate'] as const;

/** A prayer request as the list endpoint returns it. */
export type PrayerRequestView = Omit<PrayerRequest, 'requesterId'> & {
  requesterId: string | null;
  requester?: { id: string; firstName: string; lastName: string; avatarUrl: string | null } | null;
  _count?: { prayers: number; comments: number };
  /** Whether the current user has already prayed for this request. */
  hasPrayed: boolean;
};

export class PrayerService {
  private prayerRepository: PrayerRequestRepository;
  private churchRepository: ChurchRepository;

  constructor() {
    this.prayerRepository = new PrayerRequestRepository();
    this.churchRepository = new ChurchRepository();
  }

  async getPrayerRequests(
    churchId: string,
    userId: string,
    params: PaginationParams
  ): Promise<PaginatedResponse<PrayerRequestView>> {
    const days = await this.churchRepository.getDisplayDays(churchId);
    const createdAfter = displayCutoff(days.prayer);
    const rows = await this.prayerRepository.findByChurch(churchId, userId, params, createdAfter);

    const prayers = rows.map(({ prayers: myPrayers, ...request }) => {
      const view: PrayerRequestView = { ...request, hasPrayed: myPrayers.length > 0 };
      // Anonymous requests reveal who asked only to the requester themselves
      if (request.isAnonymous && request.requesterId !== userId) {
        view.requester = null;
        view.requesterId = null;
      }
      return view;
    });

    const total = await this.prayerRepository.count(
      this.prayerRepository.visibleWhere(churchId, userId, createdAfter)
    );

    return paginatedResponse(prayers, params, total);
  }

  async createPrayerRequest(
    data: {
      title: string;
      description: string;
      category?: string;
      isAnonymous?: boolean;
      isPrivate?: boolean;
    },
    requesterId: string,
    churchId: string
  ): Promise<PrayerRequest> {
    return this.prayerRepository.create({
      ...pickFields(data, EDITABLE_FIELDS),
      requesterId,
      churchId,
      status: 'ACTIVE',
    });
  }

  async updatePrayerRequest(
    id: string,
    data: Partial<PrayerRequest>,
    userId: string,
    churchId: string
  ): Promise<PrayerRequest> {
    const prayer = await this.prayerRepository.findById(id);

    if (!prayer || prayer.churchId !== churchId) {
      throw new NotFoundError('Prayer request not found');
    }

    if (prayer.requesterId !== userId) {
      throw new ForbiddenError('Only the requester can update this prayer request');
    }

    return this.prayerRepository.update(id, pickFields(data, EDITABLE_FIELDS));
  }

  async markAsAnswered(id: string, userId: string, churchId: string): Promise<PrayerRequest> {
    const prayer = await this.prayerRepository.findById(id);

    if (!prayer || prayer.churchId !== churchId) {
      throw new NotFoundError('Prayer request not found');
    }

    if (prayer.requesterId !== userId) {
      throw new ForbiddenError('Only the requester can update this prayer request');
    }

    return this.prayerRepository.update(id, { status: 'ANSWERED', answeredAt: new Date() });
  }

  async addPrayer(prayerRequestId: string, userId: string, churchId: string): Promise<void> {
    const prayer = await this.prayerRepository.findById(prayerRequestId);

    if (!prayer || prayer.churchId !== churchId) {
      throw new NotFoundError('Prayer request not found');
    }

    const hasPrayed = await this.prayerRepository.hasPrayed(prayerRequestId, userId);
    
    if (hasPrayed) {
      throw new ConflictError('You have already prayed for this request');
    }

    await this.prayerRepository.addPrayer(prayerRequestId, userId);
  }

  async removePrayer(prayerRequestId: string, userId: string, churchId: string): Promise<void> {
    const prayer = await this.prayerRepository.findById(prayerRequestId);

    if (!prayer || prayer.churchId !== churchId) {
      throw new NotFoundError('Prayer request not found');
    }

    const removed = await this.prayerRepository.removePrayer(prayerRequestId, userId);
    if (!removed) {
      throw new BadRequestError('You have not prayed for this request');
    }
  }
}