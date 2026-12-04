'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Cake, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { assetUrl } from '@/lib/asset-url';
import { useThemeStore } from '@/lib/stores/theme.store';

export interface BirthdayPerson {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** The next birthday, YYYY-MM-DD. */
  nextBirthday: string;
  daysUntil: number;
}

interface BirthdaysPayload {
  date: string;
  today: BirthdayPerson[];
  upcoming: BirthdayPerson[];
  me: { birthDate: string | null; birthdayPromptSnoozedUntil: string | null };
}

/** Upcoming birthdays shown before the "+N" button. */
const PREVIEW_COUNT = 5;

const cardCls = 'bg-card text-card-foreground rounded-xl shadow-sm border border-border p-5';
const headingCls = 'text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3';

/** YYYY-MM-DD in the browser's timezone, so "today" is the member's own today. */
function localDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const initialsOf = (firstName: string, lastName: string): string =>
  `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();

const daysLabel = (n: number) => (n === 1 ? 'in 1 day' : `in ${n} days`);

const shortDate = (yyyyMmDd: string) =>
  new Date(`${yyyyMmDd}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function BirthdayAvatar({ person }: { person: BirthdayPerson }) {
  const name = `${person.firstName} ${person.lastName}`;
  if (person.avatarUrl) {
    return <img src={assetUrl(person.avatarUrl)} alt={name} className="w-10 h-10 rounded-full object-cover shrink-0" />;
  }
  return (
    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-foreground text-sm font-semibold shrink-0">
      {initialsOf(person.firstName, person.lastName)}
    </div>
  );
}

function PersonRow({ person, right }: { person: BirthdayPerson; right: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <BirthdayAvatar person={person} />
      <span className="font-medium text-foreground truncate flex-1 min-w-0">
        {person.firstName} {person.lastName}
      </span>
      <span className="text-sm text-muted-foreground shrink-0">{right}</span>
    </li>
  );
}

/**
 * Dashboard birthday section: the complete-your-profile prompt, today's birthdays,
 * and the coming week's birthdays with a "+N" button for the full list.
 */
export default function BirthdayCards() {
  const { primary } = useThemeStore();
  const [data, setData] = useState<BirthdaysPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [snoozedHere, setSnoozedHere] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    api
      .get(`/users/birthdays?date=${localDateString()}`)
      .then((res) => setData(res.data.data))
      .catch(() => setFailed(true));
  }, []);

  const snoozedUntil = data?.me?.birthdayPromptSnoozedUntil;
  const promptSnoozed = snoozedHere || (!!snoozedUntil && new Date(snoozedUntil).getTime() > Date.now());
  const showPrompt = !!data && !data.me?.birthDate && !promptSnoozed;

  const remindLater = async () => {
    setSnoozing(true);
    try {
      await api.post('/users/me/birthday-prompt/snooze');
      setSnoozedHere(true);
    } catch {
      toast.error("Couldn't save your reminder. Please try again.");
    } finally {
      setSnoozing(false);
    }
  };

  if (failed) {
    return <div className={`${cardCls} mb-6 text-sm text-muted-foreground`}>Couldn&apos;t load birthdays</div>;
  }

  const today = data?.today ?? [];
  const upcoming = data?.upcoming ?? [];
  const preview = upcoming.slice(0, PREVIEW_COUNT);
  const hiddenCount = upcoming.length - preview.length;

  return (
    <div className="mb-6 space-y-4">
      {showPrompt && (
        <div className={`${cardCls} flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between`} style={{ borderLeft: `4px solid ${primary}` }}>
          <div className="flex gap-3">
            <Cake size={22} color={primary} className="shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-foreground">Complete your profile</h3>
              <p className="text-sm text-muted-foreground mt-0.5">
                Add your birthday so your church can celebrate with you.
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={remindLater}
              disabled={snoozing}
              className="text-sm px-3 py-2 rounded-lg border border-border text-foreground hover:bg-muted disabled:opacity-60"
            >
              Remind me later
            </button>
            <Link href="/settings" className="text-sm px-3 py-2 rounded-lg text-white" style={{ background: primary }}>
              Complete profile
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className={cardCls}>
          <h3 className={headingCls}>Birthdays today</h3>
          {!data ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : today.length === 0 ? (
            <p className="text-muted-foreground text-sm">No birthdays today</p>
          ) : (
            <ul className="divide-y divide-border">
              {today.map((p) => (
                <PersonRow key={p.id} person={p} right="Today" />
              ))}
            </ul>
          )}
        </section>

        <section className={cardCls}>
          <h3 className={headingCls}>Upcoming this week</h3>
          {!data ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : upcoming.length === 0 ? (
            <p className="text-muted-foreground text-sm">No upcoming birthdays this week</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {preview.map((p) => (
                  <PersonRow
                    key={p.id}
                    person={p}
                    right={
                      <>
                        <span>{daysLabel(p.daysUntil)}</span> <span className="opacity-70">· {shortDate(p.nextBirthday)}</span>
                      </>
                    }
                  />
                ))}
              </ul>
              {hiddenCount > 0 && (
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setMoreOpen(true)}
                    className="w-10 h-10 rounded-full bg-muted text-foreground text-sm font-semibold flex items-center justify-center hover:opacity-80"
                  >
                    +{hiddenCount}
                  </button>
                  <span className="text-sm text-muted-foreground">more this week</span>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <Dialog.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[min(90vw,28rem)] max-h-[80vh] overflow-y-auto bg-card text-card-foreground rounded-xl shadow-lg border border-border p-5">
            <div className="flex items-start justify-between gap-4 mb-1">
              <Dialog.Title className="text-lg font-semibold text-foreground">Upcoming birthdays</Dialog.Title>
              <Dialog.Close className="text-muted-foreground hover:text-foreground" aria-label="Close">
                <X size={18} />
              </Dialog.Close>
            </div>
            <Dialog.Description className="text-sm text-muted-foreground mb-3">
              Birthdays in the next 7 days
            </Dialog.Description>
            <ul className="divide-y divide-border">
              {upcoming.map((p) => (
                <PersonRow
                  key={p.id}
                  person={p}
                  right={
                    <>
                      <span>{daysLabel(p.daysUntil)}</span> <span className="opacity-70">· {shortDate(p.nextBirthday)}</span>
                    </>
                  }
                />
              ))}
            </ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
