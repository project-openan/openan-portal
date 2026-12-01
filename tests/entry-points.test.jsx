// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// The dev entry renders PortalApp with the framework repo's plugin config.
// The virtual plugin-registry module only exists under the Vite build plugin,
// so the test substitutes an empty registry; the backend boundary is fully
// mocked so no request ever leaves the process.
const apiModule = vi.hoisted(() => ({ adapterCalls: [] }));
vi.mock('../portal/src/plugins.config.js', () => ({ default: { plugins: [] } }));
vi.mock('../portal/src/service/api.js', () => {
    const record = (url) => { apiModule.adapterCalls.push(url); return Promise.reject(new Error('backend unavailable')); };
    const stubInstance = { get: record, post: record, put: record, delete: record, defaults: {}, getUri: () => '' };
    return {
        default: { ...stubInstance, interceptors: { response: { use: vi.fn() } } },
        createApi: vi.fn(() => stubInstance),
        authCheck: () => record('/auth/check'),
        login: () => record('/auth/login'),
        logout: () => record('/auth/logout'),
        changePassword: () => record('/auth/change-password'),
        register: vi.fn(),
        getDisabledPlugins: vi.fn(async () => ({ disabled_plugins: [], stored: false })),
        setDisabledPlugins: vi.fn(async () => ({})),
    };
});

beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    localStorage.clear();
    sessionStorage.clear();
});
afterEach(() => { vi.resetModules(); });

test('main.jsx boots the full portal shell into #root and lands on the login screen', async () => {
    await import('../portal/src/main.jsx');
    const root = document.getElementById('root');
    // authCheck fails without a backend → the shell falls back to the login card
    await vi.waitFor(() => {
        expect(root.querySelector('input[autocomplete="current-password"]')).toBeTruthy();
    }, { timeout: 5000 });
    expect(root.textContent).toContain('Access Password');
    expect(apiModule.adapterCalls.some(url => url.includes('/auth/check'))).toBe(true);
});
