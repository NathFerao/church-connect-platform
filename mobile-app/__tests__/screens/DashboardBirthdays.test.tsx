import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import DashboardScreen from '../../src/screens/DashboardScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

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

/** Answers the dashboard's stat calls with zero, and the birthdays call with the given payload or an error. */
function stubBirthdays(
  birthdays: { today?: Person[]; upcoming?: Person[]; me?: { birthDate: string | null; birthdayPromptSnoozedUntil: string | null } } | 'error'
) {
  api.get.mockImplementation(async (url: string) => {
    if (url.startsWith('/users/birthdays')) {
      if (birthdays === 'error') throw new Error('boom');
      return ok({
        date: '2026-12-04',
        today: birthdays.today ?? [],
        upcoming: birthdays.upcoming ?? [],
        me: birthdays.me ?? { birthDate: '1990-06-15', birthdayPromptSnoozedUntil: null },
      });
    }
    return paginated([], 0);
  });
}

beforeEach(() => {
  resetStores();
  api.post.mockReset();
  api.get.mockReset();
});

describe('DashboardScreen birthdays', () => {
  it('says "No birthdays today" when nobody has a birthday today', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({});
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('No birthdays today')).toBeTruthy();
    expect(screen.getByText('No upcoming birthdays this week')).toBeTruthy();
  });

  it('shows today\'s birthdays with the photo when there is one and initials when there is not', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({ today: [person('Tina', 'Today', 0, 'https://cdn.test/tina.jpg'), person('Ugo', 'Ogbu', 0)] });
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('Tina Today')).toBeTruthy();
    expect(screen.getByText('Ugo Ogbu')).toBeTruthy();
    expect(screen.getByTestId('avatar-image')).toBeTruthy();
    expect(screen.getByText('UO')).toBeTruthy();
    expect(screen.queryByText('No birthdays today')).toBeNull();
  });

  it('shows how many days until each upcoming birthday', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({ upcoming: [person('Uma', 'One', 1), person('Vic', 'Five', 5)] });
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('Uma One')).toBeTruthy();
    expect(screen.getByText('in 1 day')).toBeTruthy();
    expect(screen.getByText('in 5 days')).toBeTruthy();
  });

  it('shows up to five upcoming birthdays and a +N button for the rest', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({ upcoming: Array.from({ length: 7 }, (_, i) => person(`Person${i + 1}`, 'Week', i + 1)) });
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('Person5 Week')).toBeTruthy();
    expect(screen.queryByText('Person6 Week')).toBeNull();
    expect(screen.getByText('+2')).toBeTruthy();
  });

  it('opens the full list of the upcoming week from the +N button', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({ upcoming: Array.from({ length: 7 }, (_, i) => person(`Person${i + 1}`, 'Week', i + 1)) });
    renderWithProviders(<DashboardScreen />);

    fireEvent.press(await screen.findByText('+2'));
    expect(await screen.findByText('Person6 Week')).toBeTruthy();
    expect(screen.getByText('Person7 Week')).toBeTruthy();
  });

  it('has no +N button when everything fits', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays({ upcoming: [person('Uma', 'One', 1), person('Vic', 'Two', 2)] });
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('Uma One')).toBeTruthy();
    expect(screen.queryByText(/^\+\d+$/)).toBeNull();
  });

  it('shows an error state when the birthdays cannot be loaded', async () => {
    setLoggedIn(makeUser(), makeChurch());
    stubBirthdays('error');
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText("Couldn't load birthdays")).toBeTruthy();
  });

  describe('complete-your-profile prompt', () => {
    it('is shown when the user has no birthday and is not snoozed', async () => {
      setLoggedIn(makeUser(), makeChurch());
      stubBirthdays({ me: { birthDate: null, birthdayPromptSnoozedUntil: null } });
      renderWithProviders(<DashboardScreen />);

      expect(await screen.findByText('Complete your profile')).toBeTruthy();
    });

    it('is hidden once a birthday is set', async () => {
      setLoggedIn(makeUser(), makeChurch());
      stubBirthdays({ me: { birthDate: '1990-06-15', birthdayPromptSnoozedUntil: null } });
      renderWithProviders(<DashboardScreen />);

      expect(await screen.findByText('No birthdays today')).toBeTruthy();
      expect(screen.queryByText('Complete your profile')).toBeNull();
    });

    it('is hidden while the user has snoozed it', async () => {
      setLoggedIn(makeUser(), makeChurch());
      const twoDaysAhead = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      stubBirthdays({ me: { birthDate: null, birthdayPromptSnoozedUntil: twoDaysAhead } });
      renderWithProviders(<DashboardScreen />);

      expect(await screen.findByText('No birthdays today')).toBeTruthy();
      expect(screen.queryByText('Complete your profile')).toBeNull();
    });

    it('"Remind me later" saves a 7-day snooze and hides the prompt', async () => {
      setLoggedIn(makeUser(), makeChurch());
      stubBirthdays({ me: { birthDate: null, birthdayPromptSnoozedUntil: null } });
      api.post.mockResolvedValue(ok({ birthdayPromptSnoozedUntil: '2026-12-11T00:00:00.000Z' }));
      renderWithProviders(<DashboardScreen />);

      fireEvent.press(await screen.findByText('Remind me later'));

      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/users/me/birthday-prompt/snooze'));
      await waitFor(() => expect(screen.queryByText('Complete your profile')).toBeNull());
    });
  });
});
