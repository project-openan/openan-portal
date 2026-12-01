// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MockPortal } from '../packages/portal-sdk/src/standalone.jsx';
import { usePortalContext } from '../packages/portal-sdk/src/plugin-context.jsx';

afterEach(cleanup);

const Probe = ({ onReady }) => {
    const ctx = usePortalContext();
    onReady(ctx);
    return <button onClick={() => ctx.theme.toggle()}>toggle theme</button>;
};

test('MockPortal wraps children with a ready-to-use admin context', () => {
    const captured = [];
    render(<MockPortal><Probe onReady={ctx => captured.push(ctx)} /></MockPortal>);
    const ctx = captured[0];
    // same-origin api client (empty baseURL), an authenticated admin session
    expect(ctx.api.defaults.withCredentials).toBe(true);
    expect(ctx.api.defaults.baseURL).toBe('');
    expect(ctx.auth).toMatchObject({ user: 'admin', role: 'admin', isAuthenticated: true });
    expect(ctx.i18n.t('any.key')).toBe('any.key');
    expect(ctx.i18n.language).toBe('en');
    expect(ctx.navigate).toBeTypeOf('function');
    expect(ctx.router).toEqual({ location: { pathname: '/' }, params: {} });
});

test('standalone mode starts dark and the theme toggle flips the html class', async () => {
    const user = userEvent.setup();
    render(<MockPortal><Probe onReady={() => {}} /></MockPortal>);
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true));
    expect(document.documentElement.style.colorScheme).toBe('dark');
    await user.click(screen.getByText('toggle theme'));
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(false));
    expect(document.documentElement.style.colorScheme).toBe('light');
});

test('the injected capability stubs are callable and behave as documented', async () => {
    const user = userEvent.setup();
    const captured = [];
    render(<MockPortal><Probe onReady={ctx => captured.push(ctx)} /></MockPortal>);
    const ctx = captured[0];
    // the mock session endpoints resolve without touching any backend
    await ctx.auth.login('x', 'y');
    await ctx.auth.logout();
    await expect(ctx.auth.check()).resolves.toEqual({ auth_required: false });
    // theme can be set directly, i18n switches language, navigation is a no-op
    ctx.theme.setDark(false);
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(false));
    ctx.i18n.changeLanguage('zh');
    ctx.navigate('/somewhere');
    await user.click(screen.getByText('toggle theme'));
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true));
});
