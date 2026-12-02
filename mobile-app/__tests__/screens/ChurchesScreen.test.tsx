import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import ChurchesScreen from '../../src/screens/ChurchesScreen';
import ChurchFormScreen from '../../src/screens/ChurchFormScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, makeNavigation, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const churches = [
  { id: 'church-1', name: 'Grace Chapel', city: 'Austin', state: 'TX', email: 'hi@grace.org',
    createdAt: '2026-01-15T12:00:00.000Z', _count: { users: 12 } },
  { id: 'church-2', name: 'Hope Church', city: null, state: null, email: null,
    createdAt: '2026-03-01T12:00:00.000Z', _count: { users: 3 } },
];

let alertSpy: jest.SpyInstance;
let navigation: ReturnType<typeof makeNavigation>;

beforeEach(() => {
  resetStores();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  navigation = { ...makeNavigation(), addListener: jest.fn(() => jest.fn()) };
});

describe('ChurchesScreen', () => {
  it('is for super admins only', () => {
    setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }));
    renderWithProviders(<ChurchesScreen navigation={navigation} route={{} as any} />);
    expect(screen.getByText('Only super admins can manage churches.')).toBeTruthy();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('lists every church with location and member count, and reloads on focus', async () => {
    api.get.mockResolvedValue(ok(churches));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchesScreen navigation={navigation} route={{} as any} />);

    expect(await screen.findByText('Grace Chapel')).toBeTruthy();
    expect(screen.getByText('Austin, TX')).toBeTruthy();
    expect(screen.getByText(/12 members · Created Jan 15, 2026/)).toBeTruthy();
    expect(screen.getByText('Hope Church')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/churches');
    expect(navigation.addListener).toHaveBeenCalledWith('focus', expect.any(Function));
  });

  it('opens the form to add or edit a church', async () => {
    api.get.mockResolvedValue(ok(churches));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchesScreen navigation={navigation} route={{} as any} />);
    await screen.findByText('Grace Chapel');

    fireEvent.press(screen.getByLabelText('Edit Hope Church'));
    expect(navigation.navigate).toHaveBeenCalledWith('ChurchForm', { churchId: 'church-2' });
    fireEvent.press(screen.getByTestId('fab'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('ChurchForm');
  });

  it('deletes a church after confirmation, warning when it is your own', async () => {
    api.get.mockResolvedValue(ok(churches));
    api.delete.mockResolvedValue(ok(null));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN', churchId: 'church-1' }));
    renderWithProviders(<ChurchesScreen navigation={navigation} route={{} as any} />);
    await screen.findByText('Grace Chapel');

    fireEvent.press(screen.getByLabelText('Delete Grace Chapel'));
    expect(alertSpy.mock.calls[0][1]).toMatch(/your own church/);
    expect(api.delete).not.toHaveBeenCalled();

    const confirm = alertSpy.mock.calls[0][2].find((b: any) => b.style === 'destructive');
    await act(async () => { await confirm.onPress(); });
    expect(api.delete).toHaveBeenCalledWith('/churches/church-1');
    await waitFor(() => expect(screen.queryByText('Grace Chapel')).toBeNull());
  });
});

describe('ChurchFormScreen', () => {
  it('creates a church and its first admin', async () => {
    api.post.mockResolvedValue(ok({ id: 'new' }));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchFormScreen navigation={navigation} route={{ params: undefined } as any} />);

    expect(navigation.setOptions).toHaveBeenCalledWith({ title: 'New Church' });
    fireEvent.changeText(getInputByLabel('Church Name *'), 'New Life');
    fireEvent.changeText(getInputByLabel('City'), 'Leeds');
    fireEvent.changeText(getInputByLabel('First Name *'), 'Pat');
    fireEvent.changeText(getInputByLabel('Last Name *'), 'Kim');
    fireEvent.changeText(getInputByLabel('Admin Email *'), 'pat@newlife.org');
    fireEvent.changeText(getInputByLabel('Admin Password *'), 'password123');
    fireEvent.press(screen.getByText('Create Church'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, body] = api.post.mock.calls[0];
    expect(url).toBe('/churches/register');
    expect(body).toMatchObject({
      name: 'New Life', city: 'Leeds',
      adminFirstName: 'Pat', adminLastName: 'Kim', adminEmail: 'pat@newlife.org', adminPassword: 'password123',
    });
    expect(body.primaryColor).toBeUndefined();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('checks required admin fields before calling the API', () => {
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchFormScreen navigation={navigation} route={{ params: undefined } as any} />);
    fireEvent.changeText(getInputByLabel('Church Name *'), 'New Life');
    fireEvent.press(screen.getByText('Create Church'));
    expect(alertSpy).toHaveBeenCalledWith('Error', "Please fill in the administrator's name and email");
    expect(api.post).not.toHaveBeenCalled();
  });

  it('loads a church for editing and PUTs the changes', async () => {
    api.get.mockResolvedValue(ok({ ...churches[0], primaryColor: '#123456', secondaryColor: '#654321' }));
    api.put.mockResolvedValue(ok(null));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchFormScreen navigation={navigation} route={{ params: { churchId: 'church-1' } } as any} />);

    await waitFor(() => expect(getInputByLabel('Church Name *').props.value).toBe('Grace Chapel'));
    expect(api.get).toHaveBeenCalledWith('/churches/church-1');
    expect(navigation.setOptions).toHaveBeenCalledWith({ title: 'Edit Church' });
    expect(screen.queryByText('Church Administrator')).toBeNull();

    fireEvent.changeText(getInputByLabel('Church Name *'), 'Grace Chapel North');
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.calls[0][0]).toBe('/churches/church-1');
    expect(api.put.mock.calls[0][1]).toMatchObject({
      name: 'Grace Chapel North', city: 'Austin', primaryColor: '#123456', secondaryColor: '#654321',
    });
  });

  it('goes back when the church cannot be loaded', async () => {
    api.get.mockRejectedValue(apiError(404, 'Church not found'));
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }));
    renderWithProviders(<ChurchFormScreen navigation={navigation} route={{ params: { churchId: 'gone' } } as any} />);
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Church not found'));
    expect(navigation.goBack).toHaveBeenCalled();
  });
});
