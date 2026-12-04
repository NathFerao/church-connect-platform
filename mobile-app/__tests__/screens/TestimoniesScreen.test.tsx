import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import TestimoniesScreen from '../../src/screens/TestimoniesScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, makeUser, ok, paginated, ROLES } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const testimonies = [
  {
    id: 't1', title: 'Healed Knee', content: 'Walking again after months', category: 'HEALING',
    isApproved: true, isPublished: true, createdAt: '2026-02-10T12:00:00.000Z',
    authorId: 'author-ann', author: { id: 'author-ann', firstName: 'Ann', lastName: 'Lee' },
  },
];

beforeEach(() => {
  resetStores();
  api.get.mockResolvedValue(paginated(testimonies));
});

async function renderAs(role = 'MEMBER') {
  setLoggedIn(makeUser({ role }));
  renderWithProviders(<TestimoniesScreen />);
  await screen.findByText('Healed Knee');
}

describe('TestimoniesScreen', () => {
  it('lists testimonies from the paginated response', async () => {
    await renderAs();
    expect(api.get).toHaveBeenCalledWith('/testimonies?limit=20&page=1');
    expect(screen.getByText('Walking again after months')).toBeTruthy();
    expect(screen.getByText('HEALING')).toBeTruthy();
    // Feed-style header: author on one line, date on the next
    expect(screen.getByText('Ann Lee')).toBeTruthy();
    expect(screen.getByText('Feb 10, 2026')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser());
    renderWithProviders(<TestimoniesScreen />);
    expect(await screen.findByText('No testimonies yet. Be the first to share!')).toBeTruthy();
  });

  it.each(ROLES)('shows the share button for %s', async (role) => {
    await renderAs(role);
    expect(screen.getByTestId('fab')).toBeTruthy();
  });

  it('posts title, content and category from the modal, then reloads', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok({ id: 't2' }));

    fireEvent.press(screen.getByTestId('fab'));
    expect(await screen.findByText('Share Your Testimony')).toBeTruthy();
    fireEvent.changeText(getInputByLabel('Title'), ' New Job ');
    fireEvent.changeText(getInputByLabel('Your testimony'), ' God provided ');
    fireEvent.press(screen.getByText('Provision'));
    fireEvent.press(screen.getByText('Share'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/testimonies', expect.objectContaining({
        title: 'New Job', content: 'God provided', category: 'PROVISION',
      }))
    );
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('defaults the category to OTHER', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok({ id: 't2' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Your testimony'), 'C');
    fireEvent.press(screen.getByText('Share'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/testimonies',
        expect.objectContaining({ title: 'T', content: 'C', category: 'OTHER' })
      )
    );
  });

  it('[#9] sends isPublished: true so members can see the new testimony', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok({ id: 't2' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Your testimony'), 'C');
    fireEvent.press(screen.getByText('Share'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toBe('/testimonies');
    expect(api.post.mock.calls[0][1]).toMatchObject({ isPublished: true });
  });

  it('[#23] shows an Alert when creating a testimony fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderAs();
    api.post.mockRejectedValue(apiError(400, 'Validation failed'));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title'), 'T');
    fireEvent.changeText(getInputByLabel('Your testimony'), 'C');
    fireEvent.press(screen.getByText('Share'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
  });

  describe('[#10] publishing your own unpublished testimony', () => {
    const draft = {
      id: 't9', title: 'My Draft Story', content: 'Not shared yet', category: 'OTHER',
      isApproved: false, isPublished: false, createdAt: '2026-02-11T12:00:00.000Z',
      authorId: 'user-1', author: { id: 'user-1', firstName: 'Jane', lastName: 'Doe' },
    };

    /** Anything the user can press whose text or accessible name starts with "Publish". */
    function publishControls() {
      const name = /^\s*publish/i;
      return [
        ...screen.queryAllByRole('button', { name }),
        ...screen.queryAllByText(name),
        ...screen.queryAllByLabelText(name),
      ];
    }

    it('[#10] the author sees a publish control that PUTs isPublished: true', async () => {
      api.get.mockResolvedValue(paginated([draft]));
      api.put.mockResolvedValue(ok({ ...draft, isPublished: true }));
      setLoggedIn(makeUser({ id: 'user-1', role: 'MEMBER' }));
      renderWithProviders(<TestimoniesScreen />);
      await screen.findByText('My Draft Story');

      const controls = publishControls();
      expect(controls.length).toBeGreaterThan(0);
      fireEvent.press(controls[0]);

      await waitFor(() =>
        expect(api.put).toHaveBeenCalledWith('/testimonies/t9', expect.objectContaining({ isPublished: true }))
      );
    });

    it('[#10] other members do not see the publish control', async () => {
      api.get.mockResolvedValue(paginated([draft]));
      setLoggedIn(makeUser({ id: 'someone-else', role: 'MEMBER' }));
      renderWithProviders(<TestimoniesScreen />);
      await screen.findByText('My Draft Story');

      expect(publishControls()).toHaveLength(0);
    });
  });
});

describe('TestimoniesScreen: featured', () => {
  it('marks featured testimonies with a star, like the web app', async () => {
    api.get.mockResolvedValue(paginated([
      { ...testimonies[0], isFeatured: true },
      { ...testimonies[0], id: 't2', title: 'New Job', isFeatured: false },
    ]));
    await renderAs();
    expect(screen.getByTestId('featured-t1')).toBeTruthy();
    expect(screen.queryByTestId('featured-t2')).toBeNull();
  });
});
