import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsPage from '@/app/settings/page';
import { apiMock, apiError, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

/** Per-church display windows: days each content type stays in the lists (0 = no limit). */
const churchSettings = {
  id: 'church-1',
  name: 'Grace Community Church',
  logoUrl: '/uploads/logo.png',
  primaryColor: '#112233',
  secondaryColor: '#445566',
  announcementDisplayDays: 30,
  prayerDisplayDays: 45,
  testimonyDisplayDays: 0,
  eventDisplayDays: 60,
};

const DAY_FIELDS = [
  'announcementDisplayDays',
  'prayerDisplayDays',
  'testimonyDisplayDays',
  'eventDisplayDays',
] as const;

const dayInput = (name: string) =>
  document.querySelector(`input[name="${name}"]`) as HTMLInputElement;

async function openChurchTab() {
  routeGet({ '/churches/settings': () => single(churchSettings) });
  render(<SettingsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
  await waitFor(() => expect(dayInput('announcementDisplayDays')).toHaveValue(30));
}

describe('settings page — content display windows (church admins)', () => {
  it.each<Role>(['CHURCH_ADMIN', 'SUPER_ADMIN'])('%s sees a number input for each content type, prefilled from the church', async (role) => {
    loginAs(role);
    await openChurchTab();

    expect(dayInput('announcementDisplayDays')).toHaveAttribute('type', 'number');
    expect(dayInput('prayerDisplayDays')).toHaveValue(45);
    expect(dayInput('testimonyDisplayDays')).toHaveValue(0);
    expect(dayInput('eventDisplayDays')).toHaveValue(60);
    expect(screen.getByText(/0 = no limit/i)).toBeInTheDocument();
  });

  it('saves the windows as whole numbers in PUT /churches/settings', async () => {
    loginAs('CHURCH_ADMIN');
    apiMock.put.mockReturnValue(single({}));
    await openChurchTab();

    await userEvent.clear(dayInput('announcementDisplayDays'));
    await userEvent.type(dayInput('announcementDisplayDays'), '7');
    await userEvent.clear(dayInput('testimonyDisplayDays'));
    await userEvent.type(dayInput('testimonyDisplayDays'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));

    expect(apiMock.put).toHaveBeenCalledTimes(1);
    const [url, body] = apiMock.put.mock.calls[0] as [string, Record<string, unknown>];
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

  it('blocks saving an empty window with a message, without calling the API', async () => {
    loginAs('CHURCH_ADMIN');
    await openChurchTab();

    await userEvent.clear(dayInput('eventDisplayDays'));
    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));

    expect(toast.error).toHaveBeenCalledWith('Display days must be whole numbers from 0 to 365');
    expect(apiMock.put).not.toHaveBeenCalled();
  });

  // The number inputs carry min/max/step, so the browser refuses these before submit.
  it.each(['366', '-1', '1.5'])('the browser refuses a window of %s, so the API is not called', async (value) => {
    loginAs('CHURCH_ADMIN');
    await openChurchTab();

    await userEvent.clear(dayInput('eventDisplayDays'));
    await userEvent.type(dayInput('eventDisplayDays'), value);
    expect(dayInput('eventDisplayDays').validity.valid).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));

    expect(apiMock.put).not.toHaveBeenCalled();
  });

  it('shows the backend error if the window is refused', async () => {
    loginAs('CHURCH_ADMIN');
    apiMock.put.mockImplementation(() => apiError(400, 'prayerDisplayDays must be an integer'));
    await openChurchTab();

    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('prayerDisplayDays must be an integer'));
  });
});
