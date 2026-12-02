// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Header from '../portal/src/components/header/index.jsx';
import i18n from '../portal/src/i18n/index.js';

afterEach(cleanup);
beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en');
});

// The header consumes router/auth/theme through hooks; substitute stable
// stand-ins so the nav behaviour is tested in isolation.
const routerState = vi.hoisted(() => ({ pathname: '/healthy', navigate: vi.fn() }));
const authState = vi.hoisted(() => ({ value: {} }));
const themeState = vi.hoisted(() => ({ isDark: false, toggle: vi.fn() }));
vi.mock('react-router-dom', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useLocation: () => ({ pathname: routerState.pathname }), useNavigate: () => routerState.navigate };
});
vi.mock('../portal/src/auth/AuthContext.jsx', () => ({ useAuth: () => authState.value }));
vi.mock('../portal/src/theme/ThemeContext.jsx', () => ({ useTheme: () => ({ isDark: themeState.isDark, toggle: themeState.toggle }) }));

const auth = (extra = {}) => ({
    currentUser: 'operator', currentRole: 'user', authRequired: true, isAuthenticated: true,
    isGuest: false, registrationEnabled: false, isAdmin: false, logout: vi.fn(),
    ...extra,
});
const plugin = (id, menu) => ({ id, menu });
const flat = plugin('healthy', [{ id: 'healthy', labelKey: 'healthy.title', route: '/healthy', order: 1, icon: () => <span>i</span> }]);

const renderHeader = (props = {}) =>
    render(<Header
        plugins={props.plugins ?? [flat]}
        disabledIds={props.disabledIds ?? new Set()}
        onManagePlugins={props.onManagePlugins ?? vi.fn()}
        onLogin={props.onLogin ?? vi.fn()}
        onChangePassword={props.onChangePassword ?? vi.fn()}
    />);

test('renders the brand, flat nav entries and the theme toggle', () => {
    authState.value = auth();
    renderHeader();
    expect(screen.getByText('Open Autonomous Networks')).toBeTruthy();
    expect(screen.getByText('healthy.title')).toBeTruthy();
    expect(themeState.isDark).toBe(false);
});

test('an active route is highlighted via the location match', () => {
    authState.value = auth();
    renderHeader();
    const active = screen.getByText('healthy.title');
    expect(active.className).toContain('scale-');
});

test('clicking a flat nav entry navigates to its route', async () => {
    authState.value = auth();
    renderHeader();
    await userEvent.click(screen.getByText('healthy.title'));
    expect(routerState.navigate).toHaveBeenCalledWith('/healthy');
});

describe('grouped menu items', () => {
    const grouped = plugin('center', [
        { id: 'run', labelKey: 'center.run', route: '/center/run', order: 1, group: 'Execution Center' },
        { id: 'stats', labelKey: 'center.stats', route: '/center/stats', order: 2, group: 'Execution Center' },
    ]);

    test('grouped entries collapse behind a parent button with a dropdown', async () => {
        authState.value = auth();
        renderHeader({ plugins: [grouped] });
        expect(screen.queryByText('center.run')).toBeNull();
        await userEvent.click(screen.getByText('Execution Center'));
        expect(screen.getByText('center.run')).toBeTruthy();
        expect(screen.getByText('center.stats')).toBeTruthy();
    });

    test('a grouped child navigates and closes the dropdown', async () => {
        authState.value = auth();
        renderHeader({ plugins: [grouped] });
        await userEvent.click(screen.getByText('Execution Center'));
        await userEvent.click(screen.getByText('center.stats'));
        expect(routerState.navigate).toHaveBeenCalledWith('/center/stats');
        await waitFor(() => expect(screen.queryByText('center.run')).toBeNull());
    });

    test('the breadcrumb line appears when a grouped child route is active', () => {
        authState.value = auth();
        routerState.pathname = '/center/stats';
        renderHeader({ plugins: [grouped] });
        const crumbs = screen.getByLabelText('Breadcrumb');
        expect(crumbs.textContent).toContain('Execution Center');
        expect(crumbs.textContent).toContain('center.stats');
        routerState.pathname = '/healthy';
    });

    test('an outside click closes the grouped dropdown again', async () => {
        authState.value = auth();
        renderHeader({ plugins: [grouped] });
        await userEvent.click(screen.getByText('Execution Center'));
        expect(screen.getByText('center.run')).toBeTruthy();

        await userEvent.click(document.body);
        await waitFor(() => expect(screen.queryByText('center.run')).toBeNull());
    });
});

describe('settings dropdown', () => {
    test('admins see user management and change-password entries', async () => {
        authState.value = auth({ isAdmin: true });
        const onChangePassword = vi.fn();
        renderHeader({ onChangePassword });
        await userEvent.click(screen.getByLabelText('Settings'));
        expect(screen.getByText('User Management')).toBeTruthy();
        await userEvent.click(screen.getByText('User Management'));
        expect(routerState.navigate).toHaveBeenCalledWith('/users');
        await userEvent.click(screen.getByLabelText('Settings'));
        await userEvent.click(screen.getByText('Change Password'));
        expect(onChangePassword).toHaveBeenCalledOnce();
    });

    test('plugin management entry reports the active/total ratio when plugins are disabled', async () => {
        authState.value = auth();
        const onManagePlugins = vi.fn();
        const off = plugin('off', [{ id: 'off', labelKey: 'off.title', route: '/off', order: 2 }]);
        renderHeader({ onManagePlugins, plugins: [flat, off], disabledIds: new Set(['off']) });
        await userEvent.click(screen.getByLabelText('Settings'));
        const entry = screen.getByText('Plugin Management');
        expect(entry.parentElement.textContent).toContain('1/2');
        await userEvent.click(entry);
        expect(onManagePlugins).toHaveBeenCalledOnce();
    });

    test('an outside click closes the dropdown again', async () => {
        authState.value = auth();
        renderHeader();
        await userEvent.click(screen.getByLabelText('Settings'));
        expect(screen.getByText('Plugin Management')).toBeTruthy();
        await userEvent.click(document.body);
        await waitFor(() => expect(screen.queryByText('Plugin Management')).toBeNull());
    });
});

describe('authentication area', () => {
    test('guests get a badge and login/register entries gated on registration', async () => {
        authState.value = auth({ isAuthenticated: false, isGuest: true, currentUser: null, registrationEnabled: true });
        const onLogin = vi.fn();
        renderHeader({ onLogin });
        expect(screen.getByText('Guest')).toBeTruthy();
        await userEvent.click(screen.getByText('Login'));
        expect(onLogin).toHaveBeenCalledWith('login');
        await userEvent.click(screen.getByText('Register'));
        expect(onLogin).toHaveBeenCalledWith('register');
    });

    test('authenticated admins wear the role badge and can log out', async () => {
        const logout = vi.fn();
        authState.value = auth({ isAdmin: true, logout });
        renderHeader();
        expect(screen.getByText('Admin')).toBeTruthy();
        await userEvent.click(screen.getByText('Logout'));
        expect(logout).toHaveBeenCalledOnce();
    });

    test('the language switch persists the choice', async () => {
        authState.value = auth();
        renderHeader();
        await userEvent.click(screen.getByText('EN'));
        expect(i18n.language).toBe('en');
        await userEvent.click(screen.getByText('中'));
        await waitFor(() => expect(i18n.language).toBe('zh'));
        expect(localStorage.getItem('lang')).toBe('zh');
        await i18n.changeLanguage('en');
    });

    test('the theme button toggles through the theme context', async () => {
        authState.value = auth();
        renderHeader();
        // the theme button is the only text-less button in the header
        const themeButton = [...screen.getAllByRole('button')].find(b => !b.textContent.trim());
        expect(themeButton).toBeTruthy();
        await userEvent.click(themeButton);
        expect(themeState.toggle).toHaveBeenCalledOnce();
    });
});
