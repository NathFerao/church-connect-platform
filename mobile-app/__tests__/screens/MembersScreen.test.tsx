import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import MembersScreen from '../../src/screens/MembersScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeUser, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

function member(id: string, firstName: string, lastName: string, role: string) {
  return {
    id, firstName, lastName, role, email: `${firstName.toLowerCase()}@church.org`,
    isActive: true, avatarUrl: null,
  };
}

const members = [
  member('m1', 'Alice', 'Brown', 'MEMBER'),
  member('m2', 'Bob', 'Carter', 'LEADER'),
  member('m3', 'Cara', 'Diaz', 'PASTOR'),
  member('m4', 'Dan', 'Evans', 'CHURCH_ADMIN'),
];

beforeEach(() => {
  resetStores();
  setLoggedIn(makeUser());
  api.get.mockResolvedValue(paginated(members));
});

/** Role filter chips sit in the list header, so they come before any member's role chip. */
const filter = (label: string) => screen.getAllByText(label)[0];

async function renderMembers() {
  renderWithProviders(<MembersScreen />);
  await screen.findByText('Alice Brown');
}

describe('MembersScreen', () => {
  it('lists church members with role chips and a count', async () => {
    await renderMembers();
    expect(api.get).toHaveBeenCalledWith('/users/church-members?limit=20&page=1');
    expect(screen.getByText('4 members')).toBeTruthy();
    expect(screen.getByText('bob@church.org')).toBeTruthy();
    // "Admin" appears as both a filter label and Dan's chip.
    expect(screen.getAllByText('Admin')).toHaveLength(2);
  });

  it('searches by name, case-insensitively', async () => {
    await renderMembers();
    fireEvent.changeText(screen.getByPlaceholderText('Search by name or email'), 'carter');
    expect(screen.getByText('Bob Carter')).toBeTruthy();
    expect(screen.queryByText('Alice Brown')).toBeNull();
    expect(screen.getByText('1 member')).toBeTruthy();
  });

  it('searches by email', async () => {
    await renderMembers();
    fireEvent.changeText(screen.getByPlaceholderText('Search by name or email'), 'cara@');
    expect(screen.getByText('Cara Diaz')).toBeTruthy();
    expect(screen.queryByText('Dan Evans')).toBeNull();
  });

  it('filters by role', async () => {
    await renderMembers();
    fireEvent.press(filter('Pastor'));
    expect(screen.getByText('Cara Diaz')).toBeTruthy();
    expect(screen.queryByText('Alice Brown')).toBeNull();
    expect(screen.getByText('1 member')).toBeTruthy();

    fireEvent.press(filter('All'));
    expect(screen.getByText('4 members')).toBeTruthy();
  });

  it('combines search and role filter and shows the no-match message', async () => {
    await renderMembers();
    fireEvent.press(filter('Leader'));
    fireEvent.changeText(screen.getByPlaceholderText('Search by name or email'), 'alice');
    expect(screen.getByText('No members match your search')).toBeTruthy();
    expect(screen.getByText('0 members')).toBeTruthy();
  });

  it('shows the empty state when the church has no members', async () => {
    api.get.mockResolvedValue(paginated([]));
    renderWithProviders(<MembersScreen />);
    expect(await screen.findByText('No members yet')).toBeTruthy();
  });

  it('[#13] the role filter includes SUPER_ADMIN', async () => {
    api.get.mockResolvedValue(paginated([...members, member('m5', 'Eve', 'Fox', 'SUPER_ADMIN')]));
    renderWithProviders(<MembersScreen />);
    await screen.findByText('Eve Fox');

    // Eve's role chip says "Super Admin" too; the filter chip sits in the list header, so it comes first.
    const matches = screen.getAllByText(/super\s*admin/i);
    expect(matches.length).toBeGreaterThanOrEqual(2); // a filter chip as well as Eve's role chip
    fireEvent.press(matches[0]);

    expect(screen.getByText('Eve Fox')).toBeTruthy();
    expect(screen.queryByText('Alice Brown')).toBeNull();
    expect(screen.queryByText('Dan Evans')).toBeNull();
    expect(screen.getByText('1 member')).toBeTruthy();
  });
});
