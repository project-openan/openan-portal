// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act } from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../portal/src/auth/AuthContext.jsx';
import { ThemeProvider, useTheme } from '../portal/src/theme/ThemeContext.jsx';

// The auth context talks to the backend exclusively through the service api —
// mock that boundary, not the context under test.
vi.mock('../portal/src/service/api.js', () => ({
    default: { get: vi.fn(), post: vi.fn(), interceptors: { response: { use: vi.fn() } } },
    authCheck: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
}));

import { authCheck, login as apiLogin, logout as apiLogout, changePassword as apiChangePassword } from '../portal/src/service/api.js';

afterEach(cleanup);
beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
});

// Probe component: exposes the context snapshot to assertions and offers
// buttons that invoke the context actions like the real UI would.
const Probe = () => {
    const auth = useAuth();
    const theme = useTheme();
    return (
        <div>
            <span data-testid="state">{auth.authState}</span>
            <span data-testid="user">{String(auth.currentUser)}</span>
            <span data-testid="role">{String(auth.currentRole)}</span>
            <span data-testid="authRequired">{String(auth.authRequired)}</span>
            <span data-testid="guestAllowed">{String(auth.guestAllowed)}</span>
            <span data-testid="registration">{String(auth.registrationEnabled)}</span>
            <span data-testid="passwordChanged">{String(auth.passwordChanged)}</span>
            <button onClick={() => auth.enterAsGuest()}>guest</button>
            <button onClick={() => auth.login('operator', 'pw')}>login</button>
            <button onClick={() => auth.logout().catch(() => {})}>logout</button>
            <button onClick={() => auth.changePassword('old', 'new')}>change-pw</button>
            <button onClick={() => auth.completePasswordChange()}>complete-pw</button>
            <button onClick={() => auth.checkAuth()}>recheck</button>
            <button onClick={() => auth.applyCheck({ auth_required: false, authenticated: false })}>apply-open</button>
            <button onClick={() => theme.toggle()}>theme-toggle</button>
            <span data-testid="isDark">{String(theme.isDark)}</span>
        </div>
    );
};

const renderAuth = () => render(<ThemeProvider><AuthProvider><Probe /></AuthProvider></ThemeProvider>);

const click = async name => { const user = userEvent.setup(); await user.click(screen.getByText(name)); };

describe('AuthProvider initial check', () => {
    test('a required, unauthenticated session lands on the login state', async () => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: false, guest_allowed: false });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        expect(screen.getByTestId('authRequired').textContent).toBe('true');
    });

    test('an authenticated session exposes user and role', async () => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: true, username: 'operator', role: 'admin' });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        expect(screen.getByTestId('user').textContent).toBe('operator');
        expect(screen.getByTestId('role').textContent).toBe('admin');
    });

    test('a pending forced password change gates the session as must-change', async () => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: true, username: 'operator', must_change_password: true });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('must-change'));
        expect(screen.getByTestId('user').textContent).toBe('operator');
    });

    test('auth disabled server-side counts as authenticated even without a session', async () => {
        authCheck.mockResolvedValue({ auth_required: false, authenticated: false });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        expect(screen.getByTestId('authRequired').textContent).toBe('false');
    });

    test('a returning guest keeps browsing as guest for this visit', async () => {
        sessionStorage.setItem('openan-guest-entry', '1');
        authCheck.mockResolvedValue({ auth_required: true, authenticated: false, guest_allowed: true });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('guest'));
        expect(screen.getByTestId('role').textContent).toBe('guest');
    });

    test('a failed availability check falls back to the login state', async () => {
        authCheck.mockRejectedValue(new Error('backend down'));
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
    });
});

describe('AuthProvider session actions', () => {
    beforeEach(() => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: false, guest_allowed: true });
    });

    test('enterAsGuest switches to the guest role for this visit', async () => {
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        await click('guest');
        expect(sessionStorage.getItem('openan-guest-entry')).toBe('1');
        expect(screen.getByTestId('state').textContent).toBe('guest');
    });

    test('login replaces any guest identity and honors a forced password change', async () => {
        apiLogin.mockResolvedValue({ username: 'operator', role: 'admin' });
        renderAuth();
        await click('guest');
        await click('login');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        expect(sessionStorage.getItem('openan-guest-entry')).toBeNull();
        expect(screen.getByTestId('user').textContent).toBe('operator');
        expect(screen.getByTestId('role').textContent).toBe('admin');

        apiLogin.mockResolvedValue({ username: 'fresh', must_change_password: true });
        await click('login');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('must-change'));
    });

    test('logout clears the identity even when the backend call fails', async () => {
        apiLogin.mockResolvedValue({ username: 'operator', role: 'user' });
        apiLogout.mockRejectedValue(new Error('network gone'));
        renderAuth();
        await click('login');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        await click('logout');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        expect(screen.getByTestId('user').textContent).toBe('null');
    });

    test('changePassword drops the session and raises the re-login notice', async () => {
        apiLogin.mockResolvedValue({ username: 'operator', role: 'user' });
        renderAuth();
        await click('login');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        await click('change-pw');
        expect(apiChangePassword).toHaveBeenCalledWith('old', 'new');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        expect(screen.getByTestId('passwordChanged').textContent).toBe('true');
    });

    test('completePasswordChange marks the password as changed without a backend call', async () => {
        renderAuth();
        await click('complete-pw');
        expect(screen.getByTestId('passwordChanged').textContent).toBe('true');
        expect(apiChangePassword).not.toHaveBeenCalled();
    });
});

describe('AuthProvider event integration', () => {
    test('applyCheck can open the portal at runtime when auth is disabled', async () => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: false });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        await click('apply-open');
        expect(screen.getByTestId('state').textContent).toBe('authenticated');
        expect(screen.getByTestId('authRequired').textContent).toBe('false');
    });

    test('an auth-expired event forces the login state', async () => {
        apiLogin.mockResolvedValue({ username: 'operator', role: 'user' });
        renderAuth();
        await click('login');
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        await click('guest'); // sets the flag; expiry must clear it too
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('guest'));
        window.dispatchEvent(new Event('auth-expired'));
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('unauthenticated'));
        expect(sessionStorage.getItem('openan-guest-entry')).toBeNull();
    });

    test('the 403 must-change-password event re-enters the forced flow', async () => {
        authCheck.mockResolvedValue({ auth_required: true, authenticated: true, username: 'operator' });
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('authenticated'));
        await act(async () => { window.dispatchEvent(new Event('auth-password-change-required')); });
        await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('must-change'));
    });
});

describe('ThemeProvider', () => {
    beforeEach(() => { localStorage.removeItem('theme'); document.documentElement.classList.remove('dark'); });

    test('starts dark by default, persists the choice and applies the html class', async () => {
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('isDark').textContent).toBe('true'));
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        await click('theme-toggle');
        await waitFor(() => expect(screen.getByTestId('isDark').textContent).toBe('false'));
        expect(localStorage.getItem('theme')).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    test('a saved light theme is restored', async () => {
        localStorage.setItem('theme', 'light');
        renderAuth();
        await waitFor(() => expect(screen.getByTestId('isDark').textContent).toBe('false'));
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    test('useTheme outside a provider fails with guidance', () => {
        const Probe = () => {
            try { useTheme(); } catch (e) { return e.message; }
            return null;
        };
        const { container } = render(<Probe />);
        expect(container.textContent).toBe('useTheme() must be used within a <ThemeProvider>');
    });

    test('useAuth outside a provider fails with guidance', () => {
        const Probe = () => {
            try { useAuth(); } catch (e) { return e.message; }
            return null;
        };
        const { container } = render(<Probe />);
        expect(container.textContent).toBe('useAuth() must be used within an <AuthProvider>');
    });
});
