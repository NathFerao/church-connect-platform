import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import AnnouncementsScreen from '../../src/screens/AnnouncementsScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, CREATOR_ROLES, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const announcements = [
  {
    id: 'a1', title: 'Sunday Picnic', content: 'Bring a dish to share',
    priority: 'HIGH', createdAt: '2026-03-01T12:00:00.000Z',
    author: { firstName: 'Pat', lastName: 'Smith' },
  },
  {
    id: 'a2', title: 'Choir Practice', content: 'Moved to Thursday',
    priority: 'LOW', createdAt: '2026-03-02T12:00:00.000Z',
    author: { firstName: 'Lee', lastName: 'Wong' },
  },
];

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  resetStores();
  api.get.mockResolvedValue(paginated(announcements));
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

async function renderAs(role: string) {
  setLoggedIn(makeUser({ role }));
  renderWithProviders(<AnnouncementsScreen />);
  await screen.findByText('Sunday Picnic');
}

describe('AnnouncementsScreen', () => {
  it('lists announcements from the paginated response', async () => {
    await renderAs('MEMBER');

    expect(api.get).toHaveBeenCalledWith('/announcements?limit=20&page=1');
    expect(screen.getByText('Choir Practice')).toBeTruthy();
    expect(screen.getByText('Bring a dish to share')).toBeTruthy();
    expect(screen.getByText('HIGH')).toBeTruthy();
    expect(screen.getByText('LOW')).toBeTruthy();
    // Feed-style header: author on one line, date on the next
    expect(screen.getByText('Pat Smith')).toBeTruthy();
    expect(screen.getByText('Mar 1, 2026')).toBeTruthy();
  });

  it('shows the empty state when there are none', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser());
    renderWithProviders(<AnnouncementsScreen />);
    expect(await screen.findByText('No announcements yet')).toBeTruthy();
  });

  it.each(CREATOR_ROLES)('shows the create button for %s', async (role) => {
    await renderAs(role);
    expect(screen.getByTestId('fab')).toBeTruthy();
  });

  it('hides the create button for MEMBER', async () => {
    await renderAs('MEMBER');
    expect(screen.queryByTestId('fab')).toBeNull();
  });

  it('posts title, content and priority from the create modal, then reloads the list', async () => {
    await renderAs('PASTOR');
    api.post.mockResolvedValue(ok({ id: 'a3' }));

    fireEvent.press(screen.getByTestId('fab'));
    expect(await screen.findByText('New Announcement')).toBeTruthy();

    fireEvent.changeText(getInputByLabel('Title'), '  Youth Night ');
    fireEvent.changeText(getInputByLabel('Content'), ' Pizza at 7 ');
    fireEvent.press(screen.getByText('Urgent'));
    fireEvent.press(screen.getByText('Post'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/announcements', expect.objectContaining({
        title: 'Youth Night', content: 'Pizza at 7', priority: 'URGENT',
      }))
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('defaults the priority to MEDIUM', async () => {
    await renderAs('LEADER');
    api.post.mockResolvedValue(ok({ id: 'a3' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Content'), 'C');
    fireEvent.press(screen.getByText('Post'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/announcements',
        expect.objectContaining({ title: 'T', content: 'C', priority: 'MEDIUM' })
      )
    );
  });

  it('shows the server error when posting fails', async () => {
    await renderAs('CHURCH_ADMIN');
    api.post.mockRejectedValue(apiError(403, 'Forbidden'));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Content'), 'C');
    fireEvent.press(screen.getByText('Post'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Forbidden'));
  });

  it('[#9] sends isPublished: true so members can see the new announcement', async () => {
    await renderAs('PASTOR');
    api.post.mockResolvedValue(ok({ id: 'a3' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Content'), 'C');
    fireEvent.press(screen.getByText('Post'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toBe('/announcements');
    expect(api.post.mock.calls[0][1]).toMatchObject({ isPublished: true });
  });
});

describe('AnnouncementsScreen: app-wide announcements', () => {
  it('labels app-wide announcements "All churches"', async () => {
    api.get.mockResolvedValue(paginated([
      { ...announcements[0], churchId: null },
      { ...announcements[1], churchId: 'church-1' },
    ]));
    await renderAs('MEMBER');
    expect(screen.getAllByText('All churches')).toHaveLength(1);
  });

  it('[#8] tells a SUPER_ADMIN their post goes to every church', async () => {
    await renderAs('SUPER_ADMIN');
    fireEvent.press(screen.getByTestId('fab'));
    expect(await screen.findByText(/goes to every church/)).toBeTruthy();
  });

  it('does not show that note to church staff', async () => {
    await renderAs('CHURCH_ADMIN');
    fireEvent.press(screen.getByTestId('fab'));
    await screen.findByText('New Announcement');
    expect(screen.queryByText(/goes to every church/)).toBeNull();
  });
});
