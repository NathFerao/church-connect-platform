import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RegisterPage from '@/app/register/page';
import { apiMock, apiError, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { router } from '../../mocks/next-navigation';
import { captureLocationAssign } from '../../utils/location';

vi.mock('@/lib/api', () => import('../../mocks/api'));

async function fill(password = 'password123', confirm = password) {
  await userEvent.type(screen.getByPlaceholderText('John'), 'John');
  await userEvent.type(screen.getByPlaceholderText('Doe'), 'Doe');
  await userEvent.type(screen.getByPlaceholderText('you@example.com'), 'john@example.com');
  await userEvent.type(screen.getByPlaceholderText('Min 8 characters'), password);
  await userEvent.type(screen.getByPlaceholderText('Re-enter password'), confirm);
}

describe('register page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the new account (without confirmPassword) and goes to /login', async () => {
    apiMock.post.mockReturnValue(single({}));
    render(<RegisterPage />);

    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(apiMock.post).toHaveBeenCalledWith('/auth/register', {
      email: 'john@example.com',
      password: 'password123',
      firstName: 'John',
      lastName: 'Doe',
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/login'));
    expect(toast.success).toHaveBeenCalledWith('Account created! Please log in.');
  });

  it('blocks submission when passwords do not match', async () => {
    render(<RegisterPage />);
    await fill('password123', 'password999');
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('requires at least 8 characters for the password (native validation)', () => {
    render(<RegisterPage />);
    expect(screen.getByPlaceholderText('Min 8 characters')).toHaveAttribute('minLength', '8');
    expect(screen.getByPlaceholderText('Re-enter password')).toHaveAttribute('minLength', '8');
  });

  it('shows the backend error on failure and stays on the page', async () => {
    apiMock.post.mockImplementation(() => apiError(409, 'Email already registered'));
    render(<RegisterPage />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Email already registered'));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('"Continue with Google" goes to ${API_BASE}/auth/google without doubling /api/v1', async () => {
    const loc = captureLocationAssign();
    render(<RegisterPage />);
    await userEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));
    expect(loc.href).toBe('http://localhost:5000/api/v1/auth/google');
    expect(loc.href.match(/\/api\/v1/g)).toHaveLength(1);
  });
});
