import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import ChurchSettingsScreen from '../../src/screens/ChurchSettingsScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { makeNavigation, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  MediaTypeOptions: { Images: 'Images' },
}));

const api = apiModule as unknown as MockApi;

/** Per-church display windows: days each content type stays in the lists (0 = no limit). */
const churchSettings = {
  id: 'church-1',
  name: 'Grace Chapel',
  logoUrl: null,
  primaryColor: '#4F46E5',
  secondaryColor: '#10B981',
  announcementDisplayDays: 30,
  prayerDisplayDays: 45,
  testimonyDisplayDays: 0,
  eventDisplayDays: 60,
};

const DAY_FIELDS = ['announcementDisplayDays', 'prayerDisplayDays', 'testimonyDisplayDays', 'eventDisplayDays'] as const;

const dayInput = (field: string) => screen.getByTestId(`display-days-${field}`);

async function renderAsAdmin() {
  api.get.mockResolvedValue(ok(churchSettings));
  setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }), makeChurch());
  renderWithProviders(<ChurchSettingsScreen navigation={makeNavigation()} route={{} as any} />);
  await screen.findByText('Content display');
}

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('church settings — content display windows', () => {
  it('shows a number pad for each content type, prefilled from the church', async () => {
    await renderAsAdmin();

    expect(dayInput('announcements').props.value).toBe('30');
    expect(dayInput('prayers').props.value).toBe('45');
    expect(dayInput('testimonies').props.value).toBe('0');
    expect(dayInput('events').props.value).toBe('60');
    expect(dayInput('announcements').props.keyboardType).toBe('number-pad');
    expect(screen.getByText(/0 = no limit/i)).toBeTruthy();
  });

  it('saves the windows as whole numbers in PUT /churches/settings', async () => {
    await renderAsAdmin();
    api.put.mockResolvedValue(ok({ ...churchSettings, announcementDisplayDays: 7 }));

    fireEvent.changeText(dayInput('announcements'), '7');
    fireEvent.changeText(dayInput('testimonies'), '0');
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const [url, body] = api.put.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/churches/settings');
    expect(body).toMatchObject({
      announcementDisplayDays: 7,
      prayerDisplayDays: 45,
      testimonyDisplayDays: 0,
      eventDisplayDays: 60,
    });
    for (const field of DAY_FIELDS) {
      expect(typeof body[field]).toBe('number');
    }
  });

  it.each([
    ['empty', ''],
    ['above 365', '366'],
    ['negative', '-1'],
    ['fractional', '1.5'],
    ['not a number', 'abc'],
  ])('blocks saving when a window is %s, without calling the API', async (_label, value) => {
    await renderAsAdmin();

    fireEvent.changeText(dayInput('events'), value);
    fireEvent.press(screen.getByText('Save Changes'));

    expect(Alert.alert).toHaveBeenCalledWith('Error', 'Display days must be whole numbers from 0 to 365');
    expect(api.put).not.toHaveBeenCalled();
  });

  it('shows the backend error if the window is refused', async () => {
    await renderAsAdmin();
    api.put.mockRejectedValue({ response: { data: { error: 'eventDisplayDays must be an integer' } } });

    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith('Error', 'eventDisplayDays must be an integer')
    );
  });
});
