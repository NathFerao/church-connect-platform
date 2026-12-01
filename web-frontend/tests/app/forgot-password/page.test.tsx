import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ForgotPasswordPage from '@/app/forgot-password/page';
import { apiMock, apiError, single } from '../../mocks/api';
import toast from '../../mocks/toast';

vi.mock('@/lib/api', () => import('../../mocks/api'));

describe('forgot-password page', () => {
  it('posts the email to /auth/forgot-password and shows the confirmation', async () => {
    apiMock.post.mockReturnValue(single(null));
    render(<ForgotPasswordPage />);

    await userEvent.type(screen.getByPlaceholderText('you@example.com'), 'me@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }));

    expect(apiMock.post).toHaveBeenCalledWith('/auth/forgot-password', { email: 'me@example.com' });
    expect(await screen.findByText('Check Your Email')).toBeInTheDocument();
    expect(screen.getByText('me@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Login/ })).toHaveAttribute('href', '/login');
  });

  it('shows the backend error and keeps the form on failure', async () => {
    apiMock.post.mockImplementation(() => apiError(500, 'SMTP down'));
    render(<ForgotPasswordPage />);

    await userEvent.type(screen.getByPlaceholderText('you@example.com'), 'me@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('SMTP down'));
    expect(screen.queryByText('Check Your Email')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send Reset Link' })).toBeEnabled();
  });
});
