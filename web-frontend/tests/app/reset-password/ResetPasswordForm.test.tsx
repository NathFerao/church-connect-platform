import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ResetPasswordForm from '@/app/reset-password/ResetPasswordForm';
import ResetPasswordPage from '@/app/reset-password/page';
import { apiMock, apiError, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { router, setSearchParams } from '../../mocks/next-navigation';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const newPw = () => screen.getByPlaceholderText('Min 8 characters');
const confirmPw = () => screen.getByPlaceholderText('Re-enter password');
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Reset Password' }));

describe('reset-password', () => {
  it('page.tsx wraps the form (useSearchParams) in a Suspense boundary and renders it', () => {
    setSearchParams({ token: 'abc' });
    render(<ResetPasswordPage />);
    expect(screen.getByRole('heading', { name: 'Reset Password' })).toBeInTheDocument();
  });

  it('redirects to /forgot-password when the link has no token', async () => {
    render(<ResetPasswordForm />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/forgot-password'));
    expect(toast.error).toHaveBeenCalledWith('Invalid reset link');
  });

  it('posts the token from the URL and the new password, then goes to /login', async () => {
    setSearchParams({ token: 'reset-token-1' });
    apiMock.post.mockReturnValue(single(null));
    render(<ResetPasswordForm />);

    await userEvent.type(newPw(), 'newpassword1');
    await userEvent.type(confirmPw(), 'newpassword1');
    await submit();

    expect(apiMock.post).toHaveBeenCalledWith('/auth/reset-password', {
      token: 'reset-token-1',
      newPassword: 'newpassword1',
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/login'));
    expect(toast.success).toHaveBeenCalledWith('Password reset successful!');
  });

  it('rejects mismatched passwords without calling the API', async () => {
    setSearchParams({ token: 't' });
    render(<ResetPasswordForm />);
    await userEvent.type(newPw(), 'newpassword1');
    await userEvent.type(confirmPw(), 'different12');
    await submit();

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('enforces the 8 character minimum in code (not just via minLength)', async () => {
    setSearchParams({ token: 't' });
    render(<ResetPasswordForm />);
    expect(newPw()).toHaveAttribute('minLength', '8');

    // Bypass native constraint validation to reach the handler's own check.
    const form = newPw().closest('form')!;
    form.noValidate = true;
    await userEvent.type(newPw(), 'short');
    await userEvent.type(confirmPw(), 'short');
    await submit();

    expect(toast.error).toHaveBeenCalledWith('Password must be at least 8 characters');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('shows / hides the password', async () => {
    setSearchParams({ token: 't' });
    render(<ResetPasswordForm />);
    expect(newPw()).toHaveAttribute('type', 'password');
    const toggle = newPw().parentElement!.querySelector('button')!;
    await userEvent.click(toggle);
    expect(newPw()).toHaveAttribute('type', 'text');
    expect(confirmPw()).toHaveAttribute('type', 'text');
  });

  it('shows the backend error (e.g. expired token)', async () => {
    setSearchParams({ token: 'expired' });
    apiMock.post.mockImplementation(() => apiError(400, 'Invalid or expired reset token'));
    render(<ResetPasswordForm />);
    await userEvent.type(newPw(), 'newpassword1');
    await userEvent.type(confirmPw(), 'newpassword1');
    await submit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Invalid or expired reset token'));
    expect(router.push).not.toHaveBeenCalledWith('/login');
  });
});
