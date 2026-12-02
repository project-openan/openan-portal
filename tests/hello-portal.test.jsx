// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Behavior tests for the bundled "hello-portal" example plugin: it renders the
 * portal context it was given (user, role, language) and forwards the theme
 * toggle. It is the template new plugins start from, so it must keep working.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PortalProvider } from '@openan/portal-sdk';
import HelloPortal from '../plugins/hello-portal/src/index.jsx';

afterEach(cleanup);

const renderHello = value => render(
    <PortalProvider value={value}>
        <HelloPortal />
    </PortalProvider>,
);

test('shows the signed-in user, role and language from the portal context', () => {
    const { container } = renderHello({
        auth: { user: 'operator', role: 'admin' },
        theme: { isDark: true, toggle: vi.fn() },
        i18n: { language: 'en' },
    });

    expect(screen.getByText('Hello Portal')).toBeTruthy();
    expect(container.textContent).toContain('User: operator');
    expect(container.textContent).toContain('Role: admin');
    expect(container.textContent).toContain('Language: en');
    // dark mode paints the example section with the dark palette
    expect(container.querySelector('section').getAttribute('style')).toContain('rgb(24, 34, 52)');
});

test('falls back to guest labels when the portal context has no session', () => {
    const { container } = renderHello({
        auth: {},
        theme: { isDark: false, toggle: vi.fn() },
        i18n: { language: 'zh' },
    });

    expect(container.textContent).toContain('User: Guest');
    expect(container.textContent).toContain('Role: none');
    expect(container.textContent).toContain('Language: zh');
    expect(container.querySelector('section').getAttribute('style')).toContain('rgb(255, 255, 255)');
});

test('the toggle button forwards to the portal theme toggle', async () => {
    const toggle = vi.fn();
    renderHello({
        auth: { user: 'operator', role: 'admin' },
        theme: { isDark: false, toggle },
        i18n: { language: 'en' },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(toggle).toHaveBeenCalledOnce();
});
