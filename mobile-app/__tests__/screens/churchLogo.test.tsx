import React from 'react';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useAuthStore } from '../../src/stores/auth.store';
import DashboardScreen from '../../src/screens/DashboardScreen';
import ChurchSettingsScreen from '../../src/screens/ChurchSettingsScreen';
import apiModule, { API_ORIGIN } from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { makeNavigation, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  MediaTypeOptions: { Images: 'Images' },
}));
const api = apiModule as unknown as MockApi;

const LOGO_PATH = '/uploads/logos/grace.png';

function logoUri() {
  return screen.getByTestId('church-logo').props.source.uri;
}

beforeEach(() => {
  resetStores();
});

describe('church logo URLs', () => {
  it('DashboardScreen loads a server-path logo from the API origin', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser(), makeChurch({ logoUrl: LOGO_PATH }));
    renderWithProviders(<DashboardScreen />);

    expect(logoUri()).toBe(`${API_ORIGIN}${LOGO_PATH}`);
    expect(logoUri()).toMatch(/^https?:\/\/[^/]+\/uploads\/logos\/grace\.png$/);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(6)); // one request per dashboard stat, plus birthdays
  });

  it('DashboardScreen leaves an absolute logo URL alone', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser(), makeChurch({ logoUrl: 'https://cdn.example.com/logo.png' }));
    renderWithProviders(<DashboardScreen />);

    expect(logoUri()).toBe('https://cdn.example.com/logo.png');
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(6)); // one request per dashboard stat, plus birthdays
  });

  it('ChurchSettingsScreen loads the saved server-path logo from the API origin', async () => {
    api.get.mockResolvedValue(ok({ id: 'church-1', name: 'Grace Chapel', logoUrl: LOGO_PATH }));
    setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }), makeChurch({ logoUrl: LOGO_PATH }));
    renderWithProviders(<ChurchSettingsScreen navigation={makeNavigation()} route={{} as any} />);

    await screen.findByTestId('church-logo');
    expect(api.get).toHaveBeenCalledWith('/churches/settings');
    expect(logoUri()).toBe(`${API_ORIGIN}${LOGO_PATH}`);
  });

  it('ChurchSettingsScreen shows a newly uploaded logo from the API origin and keeps the path in the store', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    api.get.mockResolvedValue(ok({ id: 'church-1', name: 'Grace Chapel', logoUrl: null }));
    api.post.mockResolvedValue(ok({ logoUrl: '/uploads/logos/new.png' }));
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/ImagePicker/picked.jpg', mimeType: 'image/jpeg', fileName: 'picked.jpg' }],
    });
    setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }), makeChurch());
    renderWithProviders(<ChurchSettingsScreen navigation={makeNavigation()} route={{} as any} />);

    fireEvent.press(await screen.findByText('Upload Logo'));

    await waitFor(() => expect(logoUri()).toBe(`${API_ORIGIN}/uploads/logos/new.png`));
    expect(useAuthStore.getState().church?.logoUrl).toBe('/uploads/logos/new.png');
  });

  it('ChurchSettingsScreen shows a local file:// logo as-is when the server returns no URL', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    api.get.mockResolvedValue(ok({ id: 'church-1', name: 'Grace Chapel', logoUrl: null }));
    api.post.mockResolvedValue(ok({}));
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/ImagePicker/picked.jpg' }],
    });
    setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }), makeChurch());
    renderWithProviders(<ChurchSettingsScreen navigation={makeNavigation()} route={{} as any} />);

    fireEvent.press(await screen.findByText('Upload Logo'));

    await waitFor(() => expect(logoUri()).toBe('file:///cache/ImagePicker/picked.jpg'));
  });
});
