/**
 * How long each content type stays in a church's lists, set by its admin in
 * days. 0 means no limit. The limit is applied on the server, so web and
 * mobile show the same lists.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_DISPLAY_DAYS = 30;

export interface DisplayDays {
  announcement: number;
  prayer: number;
  testimony: number;
  event: number;
}

/**
 * Earliest date still shown, or null for no limit. Announcements, prayers and
 * testimonies compare against createdAt; events compare against startTime, so
 * a past event stays visible for N days after it starts.
 */
export const displayCutoff = (days: number, now: Date = new Date()): Date | null =>
  days > 0 ? new Date(now.getTime() - days * DAY_MS) : null;
