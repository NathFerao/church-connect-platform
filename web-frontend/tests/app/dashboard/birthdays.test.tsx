import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Dashboard from '@/app/dashboard/page';
import { apiMock, apiError, paginated, routeGet, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

type Person = {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  nextBirthday: string;
  daysUntil: number;
};

const person = (firstName: string, lastName: string, daysUntil: number, avatarUrl: string | null = null): Person => ({
  id: `${firstName}-${lastName}`.toLowerCase(),
  firstName,
  lastName,
  avatarUrl,
  nextBirthday: '2026-12-04',
  daysUntil,
});

const me = (overrides: { birthDate?: string | null; birthdayPromptSnoozedUntil?: string | null } = {}) => ({
  birthDate: null,
  birthdayPromptSnoozedUntil: null,
  ...overrides,
});

/** Stubs the dashboard's stat endpoints plus the birthdays endpoint. */
function stubDashboard(birthdays: { today?: Person[]; upcoming?: Person[]; me?: ReturnType<typeof me> } | 'error') {
  routeGet({
    '/announcements': () => paginated([], 0),
    '/prayers': () => paginated([], 0),
    '/testimonies': () => paginated([], 0),
    '/events': () => paginated([], 0),
    '/users/church-members': () => paginated([], 0),
    '/users/birthdays': () => {
      if (birthdays === 'error') return apiError(500, 'boom');
      return single({
        date: '2026-12-04',
        today: birthdays.today ?? [],
        upcoming: birthdays.upcoming ?? [],
        me: birthdays.me ?? me({ birthDate: '1990-06-15' }),
      });
    },
  });
}

describe('dashboard birthdays', () => {
  it('says "No birthdays today" when nobody has a birthday today', async () => {
    loginAs('MEMBER');
    stubDashboard({});
    render(<Dashboard />);

    expect(await screen.findByText('No birthdays today')).toBeInTheDocument();
    expect(screen.getByText('No upcoming birthdays this week')).toBeInTheDocument();
  });

  it('shows today\'s birthdays with the photo when there is one and initials when there is not', async () => {
    loginAs('MEMBER');
    stubDashboard({
      today: [person('Tina', 'Today', 0, '/uploads/tina.jpg'), person('Ugo', 'Ogbu', 0)],
    });
    render(<Dashboard />);

    expect(await screen.findByText('Tina Today')).toBeInTheDocument();
    expect(screen.getByText('Ugo Ogbu')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Tina Today' }).getAttribute('src')).toMatch(/\/uploads\/tina\.jpg$/);
    expect(screen.getByText('UO')).toBeInTheDocument();
    expect(screen.queryByText('No birthdays today')).not.toBeInTheDocument();
  });

  it('shows how many days until each upcoming birthday', async () => {
    loginAs('MEMBER');
    stubDashboard({ upcoming: [person('Uma', 'One', 1), person('Vic', 'Five', 5)] });
    render(<Dashboard />);

    expect(await screen.findByText('Uma One')).toBeInTheDocument();
    expect(screen.getByText('in 1 day')).toBeInTheDocument();
    expect(screen.getByText('in 5 days')).toBeInTheDocument();
  });

  it('shows up to five upcoming birthdays and a +N button for the rest', async () => {
    loginAs('MEMBER');
    const upcoming = Array.from({ length: 7 }, (_, i) => person(`Person${i + 1}`, 'Week', i + 1));
    stubDashboard({ upcoming });
    render(<Dashboard />);

    expect(await screen.findByText('Person1 Week')).toBeInTheDocument();
    expect(screen.getByText('Person5 Week')).toBeInTheDocument();
    expect(screen.queryByText('Person6 Week')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+2' })).toBeInTheDocument();
  });

  it('opens the full list of the upcoming week from the +N button', async () => {
    loginAs('MEMBER');
    const upcoming = Array.from({ length: 7 }, (_, i) => person(`Person${i + 1}`, 'Week', i + 1));
    stubDashboard({ upcoming });
    render(<Dashboard />);

    fireEvent.click(await screen.findByRole('button', { name: '+2' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Person6 Week')).toBeInTheDocument();
    expect(within(dialog).getByText('Person7 Week')).toBeInTheDocument();
  });

  it('has no +N button when everything fits', async () => {
    loginAs('MEMBER');
    stubDashboard({ upcoming: [person('Uma', 'One', 1), person('Vic', 'Two', 2)] });
    render(<Dashboard />);

    expect(await screen.findByText('Uma One')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^\+\d+$/ })).not.toBeInTheDocument();
  });

  it('shows an error state when the birthdays cannot be loaded', async () => {
    loginAs('MEMBER');
    stubDashboard('error');
    render(<Dashboard />);

    expect(await screen.findByText("Couldn't load birthdays")).toBeInTheDocument();
  });

  describe('complete-your-profile prompt', () => {
    it('is shown when the user has no birthday and is not snoozed', async () => {
      loginAs('MEMBER');
      stubDashboard({ me: me({ birthDate: null }) });
      render(<Dashboard />);

      expect(await screen.findByText('Complete your profile')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Complete profile' })).toHaveAttribute('href', '/settings');
    });

    it('is hidden once a birthday is set', async () => {
      loginAs('MEMBER');
      stubDashboard({ me: me({ birthDate: '1990-06-15' }) });
      render(<Dashboard />);

      await screen.findByText('No birthdays today');
      expect(screen.queryByText('Complete your profile')).not.toBeInTheDocument();
    });

    it('is hidden while the user has snoozed it', async () => {
      loginAs('MEMBER');
      const twoDaysAhead = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      stubDashboard({ me: me({ birthDate: null, birthdayPromptSnoozedUntil: twoDaysAhead }) });
      render(<Dashboard />);

      await screen.findByText('No birthdays today');
      expect(screen.queryByText('Complete your profile')).not.toBeInTheDocument();
    });

    it('"Remind me later" saves a 7-day snooze and hides the prompt', async () => {
      loginAs('MEMBER');
      stubDashboard({ me: me({ birthDate: null }) });
      apiMock.post.mockImplementation(() =>
        Promise.resolve({ data: { success: true, data: { birthdayPromptSnoozedUntil: '2026-12-11T00:00:00.000Z' } } })
      );
      render(<Dashboard />);

      fireEvent.click(await screen.findByRole('button', { name: 'Remind me later' }));

      await waitFor(() =>
        expect(apiMock.post).toHaveBeenCalledWith('/users/me/birthday-prompt/snooze')
      );
      await waitFor(() => expect(screen.queryByText('Complete your profile')).not.toBeInTheDocument());
    });
  });
});
