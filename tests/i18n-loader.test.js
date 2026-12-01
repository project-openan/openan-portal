// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import i18n, { loadPluginI18n, registerPluginI18n } from '../portal/src/i18n/index.js';

describe('registerPluginI18n', () => {
    test('registers a namespace bundle and declares it for ns-prefixed lookups', async () => {
        registerPluginI18n('i18n-test-plugin', { en: { title: 'Test Title' }, zh: { title: '测试标题' } });
        await i18n.changeLanguage('en');
        expect(i18n.t('i18n-test-plugin:title')).toBe('Test Title');
        // missing keys inside a registered namespace surface as the bare key
        expect(i18n.t('i18n-test-plugin:missing')).toBe('missing');
        await i18n.changeLanguage('zh');
        expect(i18n.t('i18n-test-plugin:title')).toBe('测试标题');
        await i18n.changeLanguage('en');
    });

    test('registering the same namespace twice is idempotent', () => {
        const nsBefore = [...i18n.options.ns];
        registerPluginI18n('i18n-test-plugin', { en: { title: 'Test Title' } });
        registerPluginI18n('i18n-test-plugin', { en: { title: 'Test Title' } });
        expect(i18n.options.ns).toEqual(nsBefore);
    });

    test('a falsy namespace registers no namespace declaration', () => {
        const nsBefore = i18n.options.ns.filter(Boolean);
        registerPluginI18n('', { en: { title: 'ignored' } });
        // the guard skips the declaration push for an empty namespace
        expect(i18n.options.ns.filter(Boolean)).toEqual(nsBefore);
    });
});

describe('loadPluginI18n', () => {
    test('a config without a namespace is a no-op', async () => {
        await expect(loadPluginI18n(null)).resolves.toBeUndefined();
        await expect(loadPluginI18n({ resources: { en: () => ({}) } })).resolves.toBeUndefined();
    });

    test('loads every locale through its loader and unwraps module defaults', async () => {
        const ns = 'i18n-loader-plugin';
        await loadPluginI18n({
            namespace: ns,
            resources: {
                en: async () => ({ default: { greeting: 'Hello' } }),
                zh: async () => ({ greeting: '你好' }),
            },
        });
        expect(i18n.t(`${ns}:greeting`)).toBe('Hello');
        await i18n.changeLanguage('zh');
        expect(i18n.t(`${ns}:greeting`)).toBe('你好');
        await i18n.changeLanguage('en');
    });

    test('an aborted signal after loading rejects before registration', async () => {
        const controller = new AbortController();
        controller.abort();
        const ns = 'i18n-aborted-plugin';
        await expect(loadPluginI18n({
            namespace: ns,
            resources: { en: async () => ({ aborted: 'loaded' }) },
        }, { signal: controller.signal })).rejects.toThrow();
        expect(i18n.t(`${ns}:aborted`)).toBe('aborted');
    });
});
