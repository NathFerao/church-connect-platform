import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TestimoniesPage from '@/app/testimonies/page';
import { apiMock, apiError, paginated, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const items = [
  {
    id: 't1',
    title: 'Healed from illness',
    content: 'Doctors were amazed',
    category: 'HEALING',
    isPublished: true,
    isFeatured: true,
    author: { firstName: 'Ann', lastName: 'Brown' },
    createdAt: '2026-11-03T10:00:00.000Z',
  },
  {
    id: 't2',
    title: 'Work in progress',
    content: 'Draft text',
    category: 'ANSWERED_PRAYER',
    isPublished: false,
    isFeatured: false,
    author: { firstName: 'Bob', lastName: 'Green' },
    createdAt: '2026-11-04T10:00:00.000Z',
  },
];

describe('testimonies page', () => {
  it('lists testimonies from GET /testimonies (paginated shape)', async () => {
    loginAs('MEMBER');
    routeGet({ '/testimonies': () => paginated(items) });
    render(<TestimoniesPage />);

    expect(await screen.findByText('Healed from illness')).toBeInTheDocument();
    expect(screen.getByText('Ann Brown')).toBeInTheDocument();
    expect(screen.getByText('Healing')).toBeInTheDocument();
    expect(screen.getByText('Answered Prayer')).toBeInTheDocument();
    expect(screen.getByText('Draft - Not published')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith('/testimonies?page=1&limit=20&sortBy=createdAt&sortOrder=desc');
  });

  it('shows the empty state', async () => {
    loginAs('MEMBER');
    routeGet({ '/testimonies': () => paginated([]) });
    render(<TestimoniesPage />);
    expect(await screen.findByText('No testimonies yet. Be the first to share!')).toBeInTheDocument();
  });

  it.each<Role>(['MEMBER', 'PASTOR', 'CHURCH_ADMIN'])('lets %s share a testimony', async (role) => {
    loginAs(role);
    routeGet({ '/testimonies': () => paginated([]) });
    render(<TestimoniesPage />);
    expect(await screen.findByRole('button', { name: /Share Testimony/ })).toBeInTheDocument();
  });

  it('posts title/content/category/isPublished', async () => {
    loginAs('MEMBER');
    routeGet({ '/testimonies': () => paginated([]) });
    apiMock.post.mockReturnValue(single({ id: 'new' }));
    render(<TestimoniesPage />);

    await userEvent.click(await screen.findByRole('button', { name: /Share Testimony/ }));
    await userEvent.type(screen.getByPlaceholderText("God's faithfulness in my life"), 'Provision');
    await userEvent.type(screen.getByPlaceholderText('Share how God has worked in your life...'), 'Rent was paid');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'PROVISION');
    await userEvent.click(screen.getByRole('checkbox', { name: /Publish immediately/ })); // -> draft
    await userEvent.click(screen.getByRole('button', { name: 'Share Testimony' }));

    expect(apiMock.post).toHaveBeenCalledWith('/testimonies', {
      title: 'Provision',
      content: 'Rent was paid',
      category: 'PROVISION',
      isPublished: false,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Testimony shared!'));
  });

  describe('[#10] publishing your own draft', () => {
    // user-1 is the id loginAs() gives the logged-in user.
    const ownDraft = {
      id: 't9',
      title: 'My draft story',
      content: 'Not ready yet',
      category: 'OTHER',
      isPublished: false,
      isFeatured: false,
      authorId: 'user-1',
      author: { id: 'user-1', firstName: 'Jane', lastName: 'Doe' },
      createdAt: '2026-11-05T10:00:00.000Z',
    };
    const othersDraft = {
      ...ownDraft,
      id: 't10',
      title: 'Someone else draft',
      authorId: 'user-2',
      author: { id: 'user-2', firstName: 'Bob', lastName: 'Green' },
    };

    it('[#10] the author sees their own unpublished testimony with a publish control that PUTs isPublished: true', async () => {
      loginAs('MEMBER');
      routeGet({ '/testimonies': () => paginated([ownDraft]) });
      apiMock.put.mockReturnValue(single({ ...ownDraft, isPublished: true }));
      render(<TestimoniesPage />);

      expect(await screen.findByText('My draft story')).toBeInTheDocument();
      const publish = screen.getByRole('button', { name: /publish/i }); // the only item in the list
      await userEvent.click(publish);

      expect(apiMock.put).toHaveBeenCalledWith(
        '/testimonies/t9',
        expect.objectContaining({ isPublished: true })
      );
    });

    it('[#10] members get no publish control on someone else\'s testimony', async () => {
      loginAs('MEMBER');
      routeGet({ '/testimonies': () => paginated([othersDraft, items[0]]) });
      render(<TestimoniesPage />);

      await screen.findByText('Someone else draft');
      expect(screen.queryByRole('button', { name: /publish/i })).not.toBeInTheDocument();
    });
  });

  it('publishes by default and surfaces backend errors', async () => {
    loginAs('MEMBER');
    routeGet({ '/testimonies': () => paginated([]) });
    apiMock.post.mockImplementation(() => apiError(400, 'Title too short'));
    render(<TestimoniesPage />);

    await userEvent.click(await screen.findByRole('button', { name: /Share Testimony/ }));
    await userEvent.type(screen.getByPlaceholderText("God's faithfulness in my life"), 'X');
    await userEvent.type(screen.getByPlaceholderText('Share how God has worked in your life...'), 'Y');
    await userEvent.click(screen.getByRole('button', { name: 'Share Testimony' }));

    expect(apiMock.post).toHaveBeenCalledWith('/testimonies', expect.objectContaining({ category: 'OTHER', isPublished: true }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Title too short'));
  });
});
