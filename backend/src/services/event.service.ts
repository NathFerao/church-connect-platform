import { Event } from '@prisma/client';
import { EventRepository } from '../repositories/event.repository';
import { ChurchRepository } from '../repositories/church.repository';
import { NotFoundError, ForbiddenError, ConflictError, BadRequestError } from '../utils/errors';
import { PaginationParams, PaginatedResponse } from '../types';
import { paginatedResponse, pickFields } from '../utils/helpers';
import { displayCutoff } from '../utils/displayWindow';
import prisma from '../config/database';
import { randomUUID } from 'crypto';

/** Fields a client may set; church and series ids are fixed by the server. */
const EDITABLE_FIELDS = [
  'title',
  'description',
  'type',
  'location',
  'imageUrl',
  'startTime',
  'endTime',
  'isAllDay',
  'isPublic',
  'maxCapacity',
] as const;

function assertEndsAfterStart(start: Date | string, end: Date | string): void {
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new BadRequestError('startTime and endTime must be valid dates');
  }
  if (endMs < startMs) {
    throw new BadRequestError('An event cannot end before it starts');
  }
}

function pad(n: number) { return String(n).padStart(2, '0'); }
function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}

interface RecurrenceInput {
  type: 'weekly' | 'custom';
  weekDays?: number[];
  weeksCount?: number;
  customDates?: string[];
}

interface CreateEventData {
  title: string;
  description: string;
  type?: string;
  location?: string | null;
  startTime: Date | string;
  endTime: Date | string;
  isAllDay?: boolean;
  isPublic?: boolean;
  maxCapacity?: number | null;
  recurrence?: RecurrenceInput;
}

export class EventService {
  private eventRepository: EventRepository;
  private churchRepository: ChurchRepository;

  constructor() {
    this.eventRepository = new EventRepository();
    this.churchRepository = new ChurchRepository();
  }

  async getEvents(
    churchId: string,
    params: PaginationParams,
    userId?: string
  ): Promise<PaginatedResponse<Event>> {
    const days = await this.churchRepository.getDisplayDays(churchId);
    const startAfter = displayCutoff(days.event);
    const rows = await this.eventRepository.findByChurch(churchId, params, userId, startAfter);
    const total = await this.eventRepository.count(this.eventRepository.visibleWhere(churchId, startAfter));

    // The repository loads only this user's registration, so one query covers the page
    const events = rows.map(({ registrations, ...event }) =>
      userId ? { ...event, isRegistered: registrations.length > 0 } : event
    );
    return paginatedResponse(events as Event[], params, total);
  }

  async getUpcomingEvents(churchId: string): Promise<Event[]> {
    return this.eventRepository.findUpcoming(churchId);
  }

  async getEventById(id: string, churchId: string): Promise<Event> {
    const event = await this.eventRepository.findById(id);
    if (!event) throw new NotFoundError('Event not found');
    if (event.churchId !== churchId) throw new ForbiddenError('Access denied');
    return event;
  }

  async createEvent(
    data: CreateEventData,
    churchId: string
  ): Promise<{ event: Event; seriesCount: number }> {
    const { recurrence } = data;
    const eventData = pickFields(data, EDITABLE_FIELDS) as Omit<CreateEventData, 'recurrence'>;
    const startTime = new Date(eventData.startTime);
    const endTime = new Date(eventData.endTime);
    assertEndsAfterStart(startTime, endTime);
    const duration = endTime.getTime() - startTime.getTime();

    if (!recurrence) {
      const event = await this.eventRepository.create({ ...eventData, startTime, endTime, churchId });
      return { event, seriesCount: 1 };
    }

    const recurrenceGroupId = randomUUID();
    let dates: Date[] = [];

    if (recurrence.type === 'weekly') {
      const weekDays = recurrence.weekDays ?? [];
      const weeksCount = recurrence.weeksCount ?? 4;
      const sunday = new Date(startTime);
      sunday.setDate(startTime.getDate() - startTime.getDay());
      sunday.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
      for (let week = 0; week < weeksCount; week++) {
        for (const day of weekDays) {
          const d = new Date(sunday);
          d.setDate(sunday.getDate() + day + week * 7);
          if (d >= startTime) dates.push(new Date(d));
        }
      }
    } else if (recurrence.type === 'custom') {
      const customDates = recurrence.customDates ?? [];
      const startKey = toDateKey(startTime);
      const allKeys = Array.from(new Set([startKey, ...customDates])).sort();
      dates = allKeys.map(key => {
        const d = new Date(key);
        d.setHours(startTime.getHours(), startTime.getMinutes(), 0, 0);
        return d;
      });
    }

    if (dates.length === 0) {
      const event = await this.eventRepository.create({ ...eventData, startTime, endTime, churchId });
      return { event, seriesCount: 1 };
    }

    const events = await prisma.$transaction(
      dates.map((date, index) =>
        prisma.event.create({
          data: {
            title: String(eventData.title),
            description: String(eventData.description),
            type: (eventData.type as any) ?? 'OTHER',
            location: eventData.location ?? null,
            isAllDay: eventData.isAllDay ?? false,
            isPublic: eventData.isPublic ?? false,
            maxCapacity: eventData.maxCapacity ?? null,
            startTime: date,
            endTime: new Date(date.getTime() + duration),
            churchId,
            recurrenceGroupId,
            recurrenceIndex: index + 1,
          },
        })
      )
    );

    return { event: events[0], seriesCount: events.length };
  }

  async updateEvent(id: string, data: Partial<Event>, churchId: string): Promise<Event> {
    const existing = await this.getEventById(id, churchId);
    const updates = pickFields(data, EDITABLE_FIELDS);

    // Check the times the event will have after the update
    assertEndsAfterStart(
      updates.startTime ?? existing.startTime,
      updates.endTime ?? existing.endTime
    );

    return this.eventRepository.update(id, updates);
  }

  async deleteEvent(id: string, churchId: string): Promise<void> {
    await this.getEventById(id, churchId);
    await this.eventRepository.delete(id);
  }

  async deleteEventSeries(recurrenceGroupId: string, churchId: string): Promise<number> {
    const sample = await prisma.event.findFirst({ where: { recurrenceGroupId, churchId } });
    if (!sample) throw new NotFoundError('Series not found or access denied');
    const { count } = await prisma.event.deleteMany({ where: { recurrenceGroupId, churchId } });
    return count;
  }

  async registerForEvent(eventId: string, userId: string, churchId: string): Promise<void> {
    const event = await this.getEventById(eventId, churchId);
    const isRegistered = await this.eventRepository.isUserRegistered(eventId, userId);
    if (isRegistered) throw new ConflictError('Already registered for this event');
    if (event.maxCapacity) {
      const count = await prisma.eventRegistration.count({ where: { eventId } });
      if (count >= event.maxCapacity) throw new ConflictError('Event is full');
    }
    await this.eventRepository.registerUser(eventId, userId);
  }

  async unregisterFromEvent(eventId: string, userId: string, churchId: string): Promise<void> {
    await this.getEventById(eventId, churchId);
    const removed = await this.eventRepository.unregisterUser(eventId, userId);
    if (!removed) throw new BadRequestError('You are not registered for this event');
  }
}