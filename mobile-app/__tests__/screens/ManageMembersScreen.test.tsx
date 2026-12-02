import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import ManageMembersScreen from '../../src/screens/ManageMembersScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const member = (id: string, firstName: string, role: string, isActive = true) => ({
  id, firstName, lastName: 'Smith', email: `${firstName.toLowerCase()}@example.com`, role, isActive,
});

const ADMIN_COUNT_URL = '/users/church-members?role=CHURCH_ADMIN&limit=200';

let alertSpy: jest.SpyInstance;

/** Routes the members list and the admin-count query. */
function mockLists(members: ReturnType<typeof member>[]) {
  api.get.mockImplementation(async (url: string) =>
    url === ADMIN_COUNT_URL
      ? paginated(members.filter((m) => m.role === 'CHURCH_ADMIN'))
      : paginated(members)
  );
}

beforeEach(() => {
  resetStores();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

async function renderAs(role = 'CHURCH_ADMIN') {
  setLoggedIn(makeUser({ role }));
  renderWithProviders(<ManageMembersScreen />);
}

describe('ManageMembersScreen', () => {
  it('blocks non-admins without loading anything they cannot see', async () => {
    mockLists([]);
    await renderAs('PASTOR');
    expect(screen.getByText('Only church admins can manage members.')).toBeTruthy();
  });

  it('lists members with role and status, and counts active admins separately', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER', false)]);
    await renderAs();

    expect(await screen.findByText('Amy Smith')).toBeTruthy();
    expect(screen.getByText('Bob Smith')).toBeTruthy();
    expect(screen.getByText('Inactive')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/users/church-members?limit=20&page=1');
    expect(api.get).toHaveBeenCalledWith(ADMIN_COUNT_URL);
  });

  it('locks role and status for the only active admin', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER')]);
    await renderAs();
    await screen.findByText('Amy Smith');

    expect(screen.getByText("The church's only active admin")).toBeTruthy();
    expect(screen.getByTestId('role-a1').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('status-a1').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('role-m1').props.accessibilityState.disabled).toBe(false);
  });

  it('does not lock admins when there are two active ones', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('a2', 'Ann', 'CHURCH_ADMIN')]);
    await renderAs();
    await screen.findByText('Amy Smith');
    expect(screen.queryByText("The church's only active admin")).toBeNull();
  });

  it('changes a role through PATCH /users/:id/role and updates the row', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER')]);
    api.patch.mockResolvedValue(ok(null));
    await renderAs();
    await screen.findByText('Bob Smith');

    fireEvent.press(screen.getByTestId('role-m1'));
    fireEvent.press(await screen.findByTestId('role-option-LEADER'));

    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/users/m1/role', { role: 'LEADER' }));
    expect(await screen.findByText('Leader')).toBeTruthy();
  });

  it('promoting a second admin unlocks the first', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER')]);
    api.patch.mockResolvedValue(ok(null));
    await renderAs();
    await screen.findByText("The church's only active admin");

    fireEvent.press(screen.getByTestId('role-m1'));
    fireEvent.press(await screen.findByTestId('role-option-CHURCH_ADMIN'));

    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/users/m1/role', { role: 'CHURCH_ADMIN' }));
    await waitFor(() => expect(screen.queryByText("The church's only active admin")).toBeNull());
  });

  it('shows the server error when a role change is refused', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER')]);
    api.patch.mockRejectedValue(apiError(400, 'Nope'));
    await renderAs();
    await screen.findByText('Bob Smith');

    fireEvent.press(screen.getByTestId('role-m1'));
    fireEvent.press(await screen.findByTestId('role-option-PASTOR'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Nope'));
    expect(screen.getAllByText('Member').length).toBeGreaterThan(0);
  });

  it('asks before deactivating, then PATCHes /users/:id/status', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER')]);
    api.patch.mockResolvedValue(ok(null));
    await renderAs();
    await screen.findByText('Bob Smith');

    fireEvent.press(screen.getByTestId('status-m1'));
    expect(api.patch).not.toHaveBeenCalled();
    const buttons = alertSpy.mock.calls[0][2];
    await act(async () => { await buttons.find((b: any) => b.text === 'Deactivate').onPress(); });

    expect(api.patch).toHaveBeenCalledWith('/users/m1/status', { isActive: false });
    expect(await screen.findByText('Inactive')).toBeTruthy();
  });

  it('activates without asking', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN'), member('m1', 'Bob', 'MEMBER', false)]);
    api.patch.mockResolvedValue(ok(null));
    await renderAs();
    await screen.findByText('Bob Smith');

    fireEvent.press(screen.getByTestId('status-m1'));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/users/m1/status', { isActive: true }));
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('creates a member and reloads the list and admin count', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN')]);
    api.post.mockResolvedValue(ok({ id: 'new' }));
    await renderAs();
    await screen.findByText('Amy Smith');
    const callsBefore = api.get.mock.calls.length;

    fireEvent.press(screen.getByText('Create Member'));
    fireEvent.changeText(getInputByLabel('First Name *'), ' Cara ');
    fireEvent.changeText(getInputByLabel('Last Name *'), 'Jones');
    fireEvent.changeText(getInputByLabel('Email *'), 'cara@example.com');
    fireEvent.changeText(getInputByLabel('Password *'), 'longenough');
    fireEvent.press(screen.getByText('Pastor'));
    fireEvent.press(screen.getByText('Create'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/users/create-member', {
        firstName: 'Cara', lastName: 'Jones', email: 'cara@example.com', password: 'longenough', role: 'PASTOR',
      })
    );
    await waitFor(() => expect(api.get.mock.calls.length).toBe(callsBefore + 2));
  });

  it('refuses a short password before calling the API', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN')]);
    await renderAs();
    await screen.findByText('Amy Smith');

    fireEvent.press(screen.getByText('Create Member'));
    fireEvent.changeText(getInputByLabel('First Name *'), 'Cara');
    fireEvent.changeText(getInputByLabel('Last Name *'), 'Jones');
    fireEvent.changeText(getInputByLabel('Email *'), 'cara@example.com');
    fireEvent.changeText(getInputByLabel('Password *'), 'short');
    fireEvent.press(screen.getByText('Create'));

    expect(alertSpy).toHaveBeenCalledWith('Error', 'Password must be at least 8 characters');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('"Generate Strong Password" fills a 12-character password', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN')]);
    await renderAs();
    await screen.findByText('Amy Smith');

    fireEvent.press(screen.getByText('Create Member'));
    fireEvent.press(screen.getByText('Generate Strong Password'));
    expect(getInputByLabel('Password *').props.value).toHaveLength(12);
  });

  it('assigns an existing user by email without altering the address', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN')]);
    api.post.mockResolvedValue(ok(null));
    await renderAs();
    await screen.findByText('Amy Smith');

    fireEvent.press(screen.getByText('Assign Existing'));
    fireEvent.changeText(getInputByLabel('Email Address *'), ' John.Doe+x@Gmail.com ');
    fireEvent.press(screen.getByText('Leader'));
    fireEvent.press(screen.getByText('Assign'));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/users/assign-to-church', { email: 'John.Doe+x@Gmail.com', role: 'LEADER' })
    );
  });

  it('shows the server error when assigning fails', async () => {
    mockLists([member('a1', 'Amy', 'CHURCH_ADMIN')]);
    api.post.mockRejectedValue(apiError(404, 'User not found'));
    await renderAs();
    await screen.findByText('Amy Smith');

    fireEvent.press(screen.getByText('Assign Existing'));
    fireEvent.changeText(getInputByLabel('Email Address *'), 'nobody@example.com');
    fireEvent.press(screen.getByText('Assign'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'User not found'));
  });
});
