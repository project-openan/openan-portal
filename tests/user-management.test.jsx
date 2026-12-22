// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UserManagement from '../portal/src/components/user_management/index.jsx';
import i18n from '../portal/src/i18n/index.js';

afterEach(cleanup);
// resetAllMocks wipes queued once-implementations too, so a test that bails
// early cannot leak its response queue into the next test.
beforeEach(async () => { vi.resetAllMocks(); await i18n.changeLanguage('en'); });

// The page talks to the admin endpoints and reads the caller's role through
// the auth context — both are boundaries for this unit.
const authState = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('../portal/src/service/api.js', () => ({
    listUsers: vi.fn(),
    createUser: vi.fn(),
    resetUserPassword: vi.fn(),
    setUserRole: vi.fn(),
    deleteUser: vi.fn(),
}));
vi.mock('../portal/src/auth/AuthContext.jsx', () => ({ useAuth: () => ({ isAdmin: authState.isAdmin }) }));

import { listUsers, createUser, resetUserPassword, setUserRole, deleteUser } from '../portal/src/service/api.js';

const users = [
    { username: 'admin', role: 'admin', must_change_password: false, created_at: '2026-01-02T03:04:05' },
    { username: 'operator', role: 'user', must_change_password: true, created_at: '2026-02-03T04:05:06' },
];
const renderPage = () => render(<UserManagement />);
const click = async el => { const user = userEvent.setup(); await user.click(el); };

test('non-admins get nothing rendered at all', () => {
    authState.isAdmin = false;
    const { container } = renderPage();
    expect(container.textContent).toBe('');
    authState.isAdmin = true;
});

test('users are listed with roles, forced-change flags and a protected admin row', async () => {
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    expect(screen.getByText('2026-01-02 03:04:05')).toBeTruthy();
    // the seeded admin shows the role badge and no role select
    const adminRow = screen.getByText('admin').closest('tr');
    expect(adminRow.textContent).toContain('Admin');
    expect(adminRow.querySelectorAll('select')).toHaveLength(0);
    // the operator row offers a role select and the reset/delete actions
    const opRow = screen.getByText('operator').closest('tr');
    expect(opRow.querySelectorAll('select')).toHaveLength(1);
    // forced-change flags render as yes/no cells
    expect(opRow.textContent).toContain('yes');
    expect(screen.getAllByText('Must change').length).toBeGreaterThanOrEqual(1);
});

test('a failed listing shows the backend detail', async () => {
    listUsers.mockRejectedValueOnce({ response: { data: { detail: 'forbidden' } } });
    renderPage();
    await waitFor(() => expect(screen.getByText('forbidden')).toBeTruthy());
});

test('an unshaped failure falls back to the localized error', async () => {
    listUsers.mockRejectedValueOnce(new Error('boom'));
    renderPage();
    await waitFor(() => expect(screen.getByText('Failed to load users')).toBeTruthy());
});

test('creating a user posts the payload and refreshes the list', async () => {
    createUser.mockResolvedValueOnce({});
    listUsers.mockResolvedValueOnce([]).mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('No users')).toBeTruthy());
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText('Username'), 'newcomer');
    await user.type(screen.getByPlaceholderText('Password'), 'Secret1!');
    await user.selectOptions(screen.getByRole('combobox'), 'admin');
    await click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.getByText('User newcomer created')).toBeTruthy());
    expect(createUser).toHaveBeenCalledWith({
        username: 'newcomer', password: 'Secret1!', role: 'admin', must_change_password: true,
    });
    expect(listUsers).toHaveBeenCalledTimes(2);
});

test('a create failure surfaces the backend detail', async () => {
    createUser.mockRejectedValueOnce({ response: { data: { message: 'name taken' } } });
    listUsers.mockResolvedValueOnce([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('Create User')).toBeTruthy());
    await userEvent.type(screen.getByPlaceholderText('Username'), 'operator');
    await userEvent.type(screen.getByPlaceholderText('Password'), 'Secret1!');
    await click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.getByText('name taken')).toBeTruthy());
});

test('the reset dialog targets the chosen user and calls the endpoint', async () => {
    resetUserPassword.mockResolvedValueOnce({});
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    await click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByText('Set a new password for operator')).toBeTruthy();
    // scope to the dialog form: the create form uses the same placeholder
    const dialog = screen.getByText('Set a new password for operator').closest('form');
    await userEvent.type(dialog.querySelector('input[type=password]'), 'NewPass9!');
    await click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(screen.getByText('Password reset for operator')).toBeTruthy());
    expect(resetUserPassword).toHaveBeenCalledWith('operator', 'NewPass9!');
});

test('deleting a user asks for confirmation and can be cancelled', async () => {
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    await click(screen.getByRole('button', { name: 'Delete' }));
    // confirm/cancel buttons appear in the row
    await click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deleteUser).not.toHaveBeenCalled();
    await click(screen.getByRole('button', { name: 'Delete' }));
    await click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(deleteUser).toHaveBeenCalledWith('operator'));
});

test('switching a role calls the endpoint with the new role', async () => {
    setUserRole.mockResolvedValueOnce({});
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    // scope to the operator row: the create form owns the other select
    const opSelect = screen.getByText('operator').closest('tr').querySelector('select');
    await userEvent.selectOptions(opSelect, 'admin');
    await waitFor(() => expect(setUserRole).toHaveBeenCalledWith('operator', 'admin'));
});

test('the forced-change checkbox is part of the created payload and refresh reloads the list', async () => {
    createUser.mockResolvedValueOnce({});
    listUsers.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    renderPage();
    await waitFor(() => expect(screen.getByText('No users')).toBeTruthy());
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText('Username'), 'relaxed');
    await user.type(screen.getByPlaceholderText('Password'), 'Secret1!');
    // uncheck the forced password change
    await user.click(screen.getByRole('checkbox'));
    const initialCalls = listUsers.mock.calls.length;
    await click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(createUser).toHaveBeenCalledOnce());
    expect(createUser.mock.calls[0][0].must_change_password).toBe(false);
    // the refresh button reloads the listing too (create refresh + manual refresh)
    await click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(listUsers.mock.calls.length).toBe(initialCalls + 2));
});

test('users without a creation timestamp render an empty cell', async () => {
    listUsers.mockResolvedValueOnce([{ username: 'legacy', role: 'user' }]);
    renderPage();
    await waitFor(() => expect(screen.getByText('legacy')).toBeTruthy());
    const row = screen.getByText('legacy').closest('tr');
    expect(row.textContent).not.toContain('T');
});

test('a failed password reset keeps the dialog and shows the backend detail', async () => {
    resetUserPassword.mockRejectedValueOnce({ response: { data: { detail: 'password too weak' } } });
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    await click(screen.getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByText('Set a new password for operator').closest('form');
    await userEvent.type(dialog.querySelector('input[type=password]'), 'NewPass9!');
    await click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => expect(screen.getByText('password too weak')).toBeTruthy());
    expect(screen.getByText('Set a new password for operator')).toBeTruthy();
});

test('the reset dialog can be dismissed without touching the backend', async () => {
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    await click(screen.getByRole('button', { name: 'Reset password' }));
    const dialog = screen.getByText('Set a new password for operator').closest('form');
    await click([...dialog.querySelectorAll('button')].find(button => button.textContent === 'Cancel'));

    expect(screen.queryByText('Set a new password for operator')).toBeNull();
    expect(resetUserPassword).not.toHaveBeenCalled();
});

test('a failed role switch shows the backend detail', async () => {
    setUserRole.mockRejectedValueOnce({ response: { data: { detail: 'cannot demote the last admin' } } });
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    const opSelect = screen.getByText('operator').closest('tr').querySelector('select');
    await userEvent.selectOptions(opSelect, 'admin');

    await waitFor(() => expect(screen.getByText('cannot demote the last admin')).toBeTruthy());
    expect(setUserRole).toHaveBeenCalledWith('operator', 'admin');
});

test('a failed delete shows the backend detail and keeps the row', async () => {
    deleteUser.mockRejectedValueOnce({ response: { data: { detail: 'user owns resources' } } });
    listUsers.mockResolvedValueOnce(users);
    renderPage();
    await waitFor(() => expect(screen.getByText('operator')).toBeTruthy());
    await click(screen.getByRole('button', { name: 'Delete' }));
    await click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => expect(screen.getByText('user owns resources')).toBeTruthy());
    expect(screen.getByText('operator')).toBeTruthy();
});
