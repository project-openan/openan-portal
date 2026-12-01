// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import {
    validateManifestMetadata,
    validateManifest,
} from '../packages/portal-sdk/src/plugin-manifest.js';
import { loadEnabledPlugins } from '../packages/portal-sdk/src/config-loader.js';
import { PortalProvider, PortalContext, usePortalContext } from '../packages/portal-sdk/src/plugin-context.jsx';
import { useContext } from 'react';

afterEach(cleanup);

const validManifest = (extra = {}) => ({
    id: 'demo-plugin',
    name: 'Demo Plugin',
    version: '1.0.0',
    routes: [{ path: '/demo', component: async () => ({}) }],
    ...extra,
});

describe('validateManifestMetadata rejects malformed manifests with all reasons', () => {
    test('a non-object manifest is rejected outright', () => {
        expect(() => validateManifestMetadata(null)).toThrow('Plugin manifest must be an object');
        expect(() => validateManifestMetadata('string')).toThrow('Plugin manifest must be an object');
    });

    test('missing id/name/version are all reported together', () => {
        expect(() => validateManifestMetadata({ routes: [] })).toThrow(/manifest\.id is required.*manifest\.name is required.*manifest\.version is required/s);
    });

    test('routes must be an absolute, unique set', () => {
        const bad = () => validateManifestMetadata(validManifest({
            routes: [{ path: 'no-slash' }, { path: 'no-slash' }],
        }));
        expect(bad).toThrow(/routes\[0\]\.path must be absolute.*duplicate route path/s);
    });

    test('route options are type-checked', () => {
        expect(() => validateManifestMetadata(validManifest({
            routes: [{ path: '/x', componentExport: 'not a name!' }],
        }))).toThrow('routes[0].componentExport must be an export name');
        expect(() => validateManifestMetadata(validManifest({
            routes: [{ path: '/x', keepMounted: 'yes' }],
        }))).toThrow('routes[0].keepMounted must be boolean');
    });

    test('unsupported lifecycle hooks are rejected explicitly', () => {
        expect(() => validateManifestMetadata(validManifest({ onInit: vi.fn(), onActivate: vi.fn() })))
            .toThrow(/onInit is unsupported; use React component effects.*onActivate is unsupported/s);
    });

    test('menu, backend, artifact names and i18n blocks are validated', () => {
        expect(() => validateManifestMetadata(validManifest({ menu: 'not-an-array' })))
            .toThrow('manifest.menu must be an array if present');
        expect(() => validateManifestMetadata(validManifest({ backend: { gateway: 'relative' } })))
            .toThrow('backend.gateway must be an absolute URL or same-origin path');
        expect(() => validateManifestMetadata(validManifest({ backend: { gateway: '/gw', authScope: 'superuser' } })))
            .toThrow('backend.authScope must be host or component');
        expect(() => validateManifestMetadata(validManifest({ entry: '../escape.js' })))
            .toThrow('unsafe artifact entry filename');
        expect(() => validateManifestMetadata(validManifest({ css: 'styles.css', entry: 'index.js' })))
            .not.toThrow();
        expect(() => validateManifestMetadata(validManifest({ menu: [{ id: 'm' }] })))
            .toThrow('menu entries require id, labelKey and absolute route');
        expect(() => validateManifestMetadata(validManifest({ menu: [{ id: 'm', labelKey: 'k', route: '/m' }] })))
            .not.toThrow();
        expect(() => validateManifestMetadata(validManifest({ i18n: { resources: { en: () => ({}) } } })))
            .toThrow('manifest.i18n.namespace is required when i18n is present');
        expect(() => validateManifestMetadata(validManifest({ i18n: { namespace: 'demo', resources: [] } })))
            .toThrow('manifest.i18n.resources must be an object');
        expect(() => validateManifestMetadata(validManifest({ i18n: { namespace: 'demo', resources: { en: 'nope' } } })))
            .toThrow('manifest.i18n.resources must contain loader functions (source mode only)');
        expect(() => validateManifestMetadata(validManifest({ i18n: { namespace: 'demo', resources: { en: () => ({}) } } })))
            .not.toThrow();
    });

    test('error messages name the plugin when an id is present', () => {
        expect(() => validateManifestMetadata(validManifest({ routes: 'bad' })))
            .toThrow('Invalid plugin manifest "demo-plugin"');
        expect(() => validateManifestMetadata({ routes: 'bad' })).toThrow('Invalid plugin manifest "?"');
    });

    test('validateManifest additionally requires lazy component loaders', () => {
        const manifest = validManifest();
        expect(() => validateManifest(validManifest({ routes: [{ path: '/x' }] })))
            .toThrow('manifest.routes[0].component must be a lazy-import function');
        expect(validateManifest(manifest)).toBe(manifest);
    });
});

describe('loadEnabledPlugins', () => {
    const entry = (id, extra = {}) => ({ id, enabled: true, manifest: async () => ({ default: validManifest({ id }) }), ...extra });

    test('empty or malformed config loads nothing', async () => {
        await expect(loadEnabledPlugins(null)).resolves.toEqual([]);
        await expect(loadEnabledPlugins({})).resolves.toEqual([]);
        await expect(loadEnabledPlugins({ plugins: [] })).resolves.toEqual([]);
        await expect(loadEnabledPlugins({ plugins: [{ ...entry('off'), enabled: false }] })).resolves.toEqual([]);
    });

    test('entries without a manifest loader fail that entry only', async () => {
        const onError = vi.fn();
        const manifests = await loadEnabledPlugins({ plugins: [{ id: 'no-loader', enabled: true }] }, { onError });
        expect(manifests).toEqual([]);
        expect(onError).toHaveBeenCalledWith('no-loader', expect.objectContaining({ message: expect.stringContaining('no manifest loader') }));
    });

    test('a manifest id that differs from its config entry is rejected', async () => {
        const onError = vi.fn();
        const manifests = await loadEnabledPlugins(
            { plugins: [entry('configured', { manifest: async () => ({ default: validManifest({ id: 'other' }) }) })] },
            { onError },
        );
        expect(manifests).toEqual([]);
        expect(onError).toHaveBeenCalledWith('configured', expect.objectContaining({ message: 'Configured plugin id does not match its manifest' }));
    });

    test('aborted loads skip the error callback (shutdown is not an error)', async () => {
        const controller = new AbortController();
        controller.abort();
        const onError = vi.fn();
        const manifests = await loadEnabledPlugins({ plugins: [{ id: 'late', enabled: true }] },
            { signal: controller.signal, onError });
        expect(manifests).toEqual([]);
        expect(onError).not.toHaveBeenCalled();
    });

    test('healthy plugins load, validate and sort by first menu order', async () => {
        const late = entry('late', { manifest: async () => ({ default: validManifest({
            id: 'late', menu: [{ id: 'l', order: 20, labelKey: 'l', route: '/late' }],
        }) }) });
        const early = entry('early', { manifest: async () => ({ default: validManifest({
            id: 'early', menu: [{ id: 'e', order: 2, labelKey: 'e', route: '/early' }],
        }) }) });
        const manifests = await loadEnabledPlugins({ plugins: [late, early] }, { onError: vi.fn() });
        expect(manifests.map(m => m.id)).toEqual(['early', 'late']);
    });

    test('the default error handler logs to the console', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await loadEnabledPlugins({ plugins: [{ id: 'broken', enabled: true }] });
        expect(errorSpy).toHaveBeenCalledWith('[Portal] Plugin broken:', expect.any(Error));
        errorSpy.mockRestore();
    });
});

describe('usePortalContext', () => {
    test('outside a provider it explains how to obtain the context', () => {
        let caught;
        const Probe = () => {
            try { usePortalContext(); } catch (e) { caught = e; }
            return null;
        };
        render(<Probe />);
        expect(caught.message).toContain('usePortalContext() must be used within a <PortalProvider>');
        expect(caught.message).toContain('<MockPortal>');
    });

    test('PortalProvider supplies the value to useContext consumers', () => {
        let ctx;
        const Probe = () => {
            ctx = useContext(PortalContext);
            return null;
        };
        render(<PortalProvider value={{ theme: { isDark: true } }}><Probe /></PortalProvider>);
        expect(ctx).toEqual({ theme: { isDark: true } });
    });
});
