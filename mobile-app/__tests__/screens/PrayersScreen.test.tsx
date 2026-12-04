import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import PrayersScreen from '../../src/screens/PrayersScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, makeUser, ok, paginated, ROLES } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const prayers = [
  {
    id: 'p1', title: 'Pray for my mum', description: 'Surgery on Friday',
    category: 'HEALING', status: 'ACTIVE', createdAt: '2026-04-05T12:00:00.000Z',
    requester: { firstName: 'Sam', lastName: 'Green' }, _count: { prayers: 4 }, hasPrayed: false,
  },
];

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  resetStores();
  api.get.mockResolvedValue(paginated(prayers));
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

async function renderAs(role = 'MEMBER') {
  setLoggedIn(makeUser({ role }));
  renderWithProviders(<PrayersScreen />);
  await screen.findByText('Pray for my mum');
}

describe('PrayersScreen', () => {
  it('lists prayer requests from the paginated response', async () => {
    await renderAs();
    expect(api.get).toHaveBeenCalledWith('/prayers?limit=20&page=1');
    expect(screen.getByText('Surgery on Friday')).toBeTruthy();
    expect(screen.getByText('HEALING')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    // Feed-style header: name on one line, date on the next
    expect(screen.getByText('Sam Green')).toBeTruthy();
    expect(screen.getByText('Apr 5')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser());
    renderWithProviders(<PrayersScreen />);
    expect(await screen.findByText('No prayer requests yet')).toBeTruthy();
  });

  it.each(ROLES)('shows the create button for %s', async (role) => {
    await renderAs(role);
    expect(screen.getByTestId('fab')).toBeTruthy();
  });

  it('posts title, description and category from the modal, then reloads', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok({ id: 'p2' }));

    fireEvent.press(screen.getByTestId('fab'));
    expect(await screen.findByText('Submit Prayer Request')).toBeTruthy();
    fireEvent.changeText(getInputByLabel('Title'), ' Job interview ');
    fireEvent.changeText(getInputByLabel('Description'), ' Tuesday morning ');
    fireEvent.press(screen.getByText('Guidance'));
    fireEvent.press(screen.getByText('Submit'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/prayers', {
        title: 'Job interview', description: 'Tuesday morning', category: 'GUIDANCE',
      })
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('defaults the category to OTHER and alerts on failure', async () => {
    await renderAs();
    api.post.mockRejectedValue(apiError(400, 'Validation failed'));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Description'), 'D');
    fireEvent.press(screen.getByText('Submit'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Validation failed'));
    expect(api.post).toHaveBeenCalledWith('/prayers', { title: 'T', description: 'D', category: 'OTHER' });
  });

  it('"I prayed" posts to /prayers/:id/pray, and a second tap deletes it', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok(null));
    api.delete.mockResolvedValue(ok(null));

    // Icons render their name as hidden text (see jest.setup.js).
    const icon = (name: string) => screen.queryByText(name, { includeHiddenElements: true });
    expect(icon('heart-outline')).toBeTruthy();

    fireEvent.press(screen.getByTestId('icon-button'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/prayers/p1/pray'));
    await waitFor(() => expect(icon('heart')).toBeTruthy());

    fireEvent.press(screen.getByTestId('icon-button'));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/prayers/p1/pray'));
    await waitFor(() => expect(icon('heart-outline')).toBeTruthy());
  });

  describe('[#15] prayed state comes from hasPrayed', () => {
    const icon = (name: string) => screen.queryByText(name, { includeHiddenElements: true });

    async function renderWith(hasPrayed: boolean, count: number) {
      api.get.mockResolvedValue(paginated([{ ...prayers[0], hasPrayed, _count: { prayers: count } }]));
      setLoggedIn(makeUser());
      renderWithProviders(<PrayersScreen />);
      await screen.findByText('Pray for my mum');
    }

    it('[#15] hasPrayed: true renders the prayed state, and tapping sends DELETE and lowers the count', async () => {
      api.delete.mockResolvedValue(ok(null));
      await renderWith(true, 4);

      expect(icon('heart')).toBeTruthy();
      expect(icon('heart-outline')).toBeNull();
      expect(screen.getByText('4')).toBeTruthy();

      fireEvent.press(screen.getByTestId('icon-button'));

      await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/prayers/p1/pray'));
      expect(api.post).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByText('3')).toBeTruthy());
      expect(icon('heart-outline')).toBeTruthy();
    });

    it('[#15] hasPrayed: false renders the not-prayed state, and tapping sends POST and raises the count', async () => {
      api.post.mockResolvedValue(ok(null));
      await renderWith(false, 4);

      expect(icon('heart-outline')).toBeTruthy();

      fireEvent.press(screen.getByTestId('icon-button'));

      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/prayers/p1/pray'));
      expect(api.delete).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByText('5')).toBeTruthy());
      expect(icon('heart')).toBeTruthy();
    });
  });
});

describe('PrayersScreen: anonymous requests', () => {
  it('sends isAnonymous: true when "Post anonymously" is switched on', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok({ id: 'p2' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'Private matter');
    fireEvent.changeText(getInputByLabel('Description'), 'Details');
    fireEvent(screen.getByTestId('anonymous-switch'), 'valueChange', true);
    fireEvent.press(screen.getByText('Submit'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/prayers', {
        title: 'Private matter', description: 'Details', category: 'OTHER', isAnonymous: true,
      })
    );
  });

  it('starts switched off each time the form opens', async () => {
    await renderAs();
    fireEvent.press(screen.getByTestId('fab'));
    fireEvent(screen.getByTestId('anonymous-switch'), 'valueChange', true);
    fireEvent.press(screen.getByText('Cancel'));
    fireEvent.press(screen.getByTestId('fab'));
    expect(screen.getByTestId('anonymous-switch').props.value).toBe(false);
  });
});
