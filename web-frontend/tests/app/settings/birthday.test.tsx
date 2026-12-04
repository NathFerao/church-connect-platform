import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsPage from '@/app/settings/page';
import { useAuthStore } from '@/lib/stores/auth.store';
import { apiMock, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const birthDateInput = () => document.querySelector('input[name="birthDate"]') as HTMLInputElement;

describe('settings page — birthday', () => {
  it('shows the birthday already saved on the account', () => {
    loginAs('MEMBER', { birthDate: '1990-06-15' });
    render(<SettingsPage />);

    expect(birthDateInput()).toHaveValue('1990-06-15');
    expect(birthDateInput()).toBeEnabled();
  });

  it('saves a new birthday with the profile and keeps it in the auth store', async () => {
    loginAs('MEMBER', { birthDate: null });
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    fireEvent.change(birthDateInput(), { target: { value: '1991-07-16' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(apiMock.put).toHaveBeenCalledWith(
      '/users/profile',
      expect.objectContaining({ birthDate: '1991-07-16' })
    );
    await waitFor(() => expect(useAuthStore.getState().user?.birthDate).toBe('1991-07-16'));
  });

  it('clears the birthday when the field is emptied', async () => {
    loginAs('MEMBER', { birthDate: '1990-06-15' });
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    fireEvent.change(birthDateInput(), { target: { value: '' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(apiMock.put).toHaveBeenCalledWith(
      '/users/profile',
      expect.objectContaining({ birthDate: null })
    );
  });

  it('leaves the birthday out of the request when the session predates the field', async () => {
    loginAs('MEMBER');
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    expect(birthDateInput()).toBeDisabled();
    expect(screen.getByText('Sign out and sign in again to add your birthday.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    const [, body] = apiMock.put.mock.calls[0];
    expect(body).not.toHaveProperty('birthDate');
  });
});
