// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../portal/src/auth/AuthContext.jsx';
import { ThemeProvider } from '../portal/src/theme/ThemeContext.jsx';
import '../portal/src/i18n/index.js';
import Login from '../portal/src/auth/Login.jsx';
import ChangePassword from '../portal/src/auth/ChangePassword.jsx';
import AuthModal from '../portal/src/auth/AuthModal.jsx';

// Auth cards talk to the backend only through the service api; the auth
// context itself is exercised in auth-context.test.jsx.
vi.mock('../portal/src/service/api.js', () => ({
    default: { get: vi.fn(), post: vi.fn(), interceptors: { response: { use: vi.fn() } } },
    authCheck: vi.fn(async () => ({ auth_required: true, authenticated: false, guest_allowed: true, registration_enabled: true })),
    login: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
    register: vi.fn(),
}));

import { login as apiLogin, register as apiRegister, changePassword as apiChangePassword, logout as apiLogout } from '../portal/src/service/api.js';

afterEach(cleanup);
beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem('theme');
    vi.clearAllMocks();
});

const renderCard = ui => render(<ThemeProvider><AuthProvider>{ui}</AuthProvider></ThemeProvider>);

const typeInto = async (placeholder, value) => {
    const user = userEvent.setup();
    await user.clear(screen.getByPlaceholderText(placeholder));
    if (value) await user.type(screen.getByPlaceholderText(placeholder), value);
};

describe('Login card', () => {
    test('submits the typed credentials and reports backend error details', async () => {
        apiLogin.mockRejectedValueOnce({ response: { data: { detail: 'Invalid credentials' } } });
        let success = 0;
        renderCard(<Login onSuccess={() => success++} />);
        await typeInto('Username', 'operator');
        await typeInto('Enter access password...', 'wrong');
        await userEvent.click(screen.getByRole('button', { name: 'Enter' }));
        expect(apiLogin).toHaveBeenCalledWith('operator', 'wrong');
        await waitFor(() => expect(screen.getByText('Invalid credentials')).toBeTruthy());
        expect(success).toBe(0);

        apiLogin.mockResolvedValueOnce({ username: 'operator', role: 'admin' });
        await userEvent.click(screen.getByRole('button', { name: 'Enter' }));
        await waitFor(() => expect(success).toBe(1));
    });

    test('an empty username falls back to the admin account', async () => {
        apiLogin.mockResolvedValueOnce({ username: 'admin' });
        renderCard(<Login />);
        await typeInto('Enter access password...', 'pw');
        await userEvent.click(screen.getByRole('button', { name: 'Enter' }));
        expect(apiLogin).toHaveBeenCalledWith('admin', 'pw');
    });

    test('register tab: mismatched confirmation is rejected before any request', async () => {
        renderCard(<Login />);
        await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
        await typeInto('Username (3-64 chars, starts with a letter)', 'newcomer');
        await typeInto('Password (min 8 chars, letters and digits)', 'pw1');
        await typeInto('Re-enter password', 'pw2');
        await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
        expect(screen.getByText('Passwords do not match')).toBeTruthy();
        expect(apiRegister).not.toHaveBeenCalled();
    });

    test('register success switches back to the login tab with a notice', async () => {
        apiRegister.mockResolvedValueOnce({});
        renderCard(<Login />);
        await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
        await typeInto('Username (3-64 chars, starts with a letter)', 'newcomer');
        await typeInto('Password (min 8 chars, letters and digits)', 'pw1');
        await typeInto('Re-enter password', 'pw1');
        await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
        await waitFor(() => expect(screen.getByText('Registered. Please sign in with your new account')).toBeTruthy());
        expect(screen.getByRole('button', { name: 'Enter' })).toBeTruthy();
    });

    test('register failure shows the backend detail', async () => {
        apiRegister.mockRejectedValueOnce({ response: { data: { message: 'username already taken' } } });
        renderCard(<Login />);
        await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
        await typeInto('Username (3-64 chars, starts with a letter)', 'operator');
        await typeInto('Password (min 8 chars, letters and digits)', 'pw1');
        await typeInto('Re-enter password', 'pw1');
        await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
        await waitFor(() => expect(screen.getByText('username already taken')).toBeTruthy());
    });

    test('the register tab can be left again through the login tab', async () => {
        renderCard(<Login />);
        await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
        await typeInto('Username (3-64 chars, starts with a letter)', 'someone');

        await userEvent.click(screen.getByRole('button', { name: 'Login' }));
        expect(screen.queryByPlaceholderText('Username (3-64 chars, starts with a letter)')).toBeNull();
        expect(screen.getByPlaceholderText('Enter access password...')).toBeTruthy();
    });

    test('guest browsing entry is offered when the server allows it', async () => {
        renderCard(<Login />);
        await userEvent.click(await screen.findByText('No account? Browse as guest →'));
        expect(sessionStorage.getItem('openan-guest-entry')).toBe('1');
    });

    test('the modal variant is compact and offers a close button', async () => {
        const onCancel = vi.fn();
        renderCard(<Login variant="modal" onCancel={onCancel} />);
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onCancel).toHaveBeenCalledOnce();
    });

    test('a forced password-change notice is shown when flagged by the context', async () => {
        const Flow = () => {
            const { completePasswordChange, passwordChanged } = useAuth();
            return <div>{passwordChanged && <p>relogin</p>}<button onClick={() => completePasswordChange()}>force-notice</button></div>;
        };
        renderCard(<Flow />);
        await userEvent.click(await screen.findByText('force-notice'));
        await waitFor(() => expect(screen.getByText('relogin')).toBeTruthy());
    });
});

describe('ChangePassword card', () => {
    const fillAndSubmit = async (oldPw, newPw, confirmPw) => {
        await typeInto('Current password', oldPw);
        await typeInto('New password', newPw);
        await typeInto('Confirm new password', confirmPw);
        await userEvent.click(screen.getByRole('button', { name: 'Change Password' }));
    };

    test('mismatched confirmation is rejected client-side', async () => {
        apiChangePassword.mockResolvedValue({});
        renderCard(<ChangePassword />);
        await fillAndSubmit('old', 'new1', 'new2');
        expect(screen.getByText('Passwords do not match')).toBeTruthy();
        expect(apiChangePassword).not.toHaveBeenCalled();
    });

    test('reusing the old password is rejected client-side', async () => {
        apiChangePassword.mockResolvedValue({});
        renderCard(<ChangePassword />);
        await fillAndSubmit('same', 'same', 'same');
        expect(screen.getByText('New password must differ from the current password.')).toBeTruthy();
        expect(apiChangePassword).not.toHaveBeenCalled();
    });

    test('success hands control back via onDone', async () => {
        const onDone = vi.fn();
        apiChangePassword.mockResolvedValueOnce({});
        renderCard(<ChangePassword onDone={onDone} />);
        await fillAndSubmit('old', 'new1', 'new1');
        await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
        expect(apiChangePassword).toHaveBeenCalledWith('old', 'new1');
    });

    test('backend failure keeps the form open with the detail', async () => {
        apiChangePassword.mockRejectedValueOnce({ response: { data: { detail: 'too weak' } } });
        const onDone = vi.fn();
        renderCard(<ChangePassword onDone={onDone} />);
        await fillAndSubmit('old', 'new1', 'new1');
        await waitFor(() => expect(screen.getByText('too weak')).toBeTruthy());
        expect(onDone).not.toHaveBeenCalled();
    });

    test('page variant offers logout, modal variant offers close', async () => {
        apiLogout.mockResolvedValue({});
        renderCard(<ChangePassword />);
        await userEvent.click(screen.getByRole('button', { name: 'Logout' }));
        expect(apiLogout).toHaveBeenCalledOnce();

        const onCancel = vi.fn();
        renderCard(<ChangePassword variant="modal" onCancel={onCancel} />);
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onCancel).toHaveBeenCalledOnce();
    });
});

describe('AuthModal', () => {
    test('renders a modal dialog; card clicks do not close, overlay and close button do', async () => {
        const onClose = vi.fn();
        renderCard(<AuthModal onClose={onClose} />);
        const dialog = screen.getByRole('dialog');
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        // clicking inside the card must not close (the card holds the form title)
        await userEvent.click(screen.getByText('Access Password'));
        expect(onClose).not.toHaveBeenCalled();
        // both the X button and the card's Close action dismiss the dialog
        await userEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
        expect(onClose).toHaveBeenCalledOnce();
        await userEvent.click(dialog);
        expect(onClose).toHaveBeenCalledTimes(2);
    });
});
