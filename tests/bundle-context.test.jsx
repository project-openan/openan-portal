// SPDX-License-Identifier: Apache-2.0
import { afterEach, expect, test, vi } from 'vitest';
import { loadPluginBundle } from '../portal/src/bundle-loader.js';
import i18n from '../portal/src/i18n/index.js';

afterEach(() => {
    delete window.__OPENAN_BUNDLE_GLOBALS_READY__;
    delete window.__OPENAN_PORTAL_CONTEXT__;
    delete window.__OPENAN_PLUGIN__legacy_language;
});

test('legacy bundles see shared language before evaluation but never plugin-specific capabilities', async () => {
    await i18n.changeLanguage('en');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
        id: 'legacy-language', name: 'Legacy Language', version: '1', entry: 'index.js', routes: [{ path: '/legacy-language' }],
    }) })));
    let bridge, observed;
    const changed = language => { observed = language; };
    vi.spyOn(document.head, 'appendChild').mockImplementation(script => {
        bridge = window.__OPENAN_PORTAL_CONTEXT__;
        bridge.i18n.on('languageChanged', changed);
        window.__OPENAN_PLUGIN__legacy_language = function LegacyLanguage() { return null; };
        queueMicrotask(() => script.onload());
        return script;
    });
    try {
        const manifest = await loadPluginBundle({ id: 'legacy-language', entry: '/plugins/legacy-language' });
        expect(manifest.id).toBe('legacy-language');
        expect(Object.isFrozen(bridge)).toBe(true);
        expect(Object.keys(bridge).sort()).toEqual(['i18n', 'mode']);
        expect(bridge.i18n).toBe(i18n);
        await i18n.changeLanguage('zh');
        expect(observed).toBe('zh');
        expect(bridge.api).toBeUndefined(); expect(bridge.auth).toBeUndefined();
    } finally { i18n.off('languageChanged', changed); }
});

test('a manifest fetch exhausts its retry and reports the last failure', async () => {
    const failing = vi.fn(async () => ({ ok: false, status: 503 }));
    vi.stubGlobal('fetch', failing);
    await expect(loadPluginBundle({ id: 'flaky', entry: '/plugins/flaky' }))
        .rejects.toThrow('Failed to fetch /plugins/flaky/plugin.manifest.json: 503');
    expect(failing).toHaveBeenCalledTimes(2); // exactly one retry
});

test('the runtime globals bridge exposes interop-safe modules before any bundle runs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
        id: 'globals-probe', name: 'Globals Probe', version: '1', entry: 'index.js', routes: [{ path: '/globals-probe' }],
    }) })));
    vi.spyOn(document.head, 'appendChild').mockImplementation(script => {
        window.__OPENAN_PLUGIN__globals_probe = function GlobalsProbe() { return null; };
        queueMicrotask(() => script.onload());
        return script;
    });
    await loadPluginBundle({ id: 'globals-probe', entry: '/plugins/globals-probe' });
    // UMD externals resolve against the host singletons
    expect(window.__OPENAN_BUNDLE_GLOBALS_READY__).toBe(true);
    expect(window.OpenANPortalSDK.loadEnabledPlugins).toBeTypeOf('function');
    expect(window.require('react').useState).toBeTypeOf('function');
    expect(window.require('react').default.useState).toBeTypeOf('function');
    expect(window.require('@openan/portal-sdk').PortalProvider).toBeTypeOf('function');
    // unknown modules fail loudly instead of silently returning undefined
    expect(() => window.require('left-pad')).toThrow('require("left-pad") is not available');
});

test('a bundle script that fails to load twice reports the last failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
        id: 'broken-script', name: 'Broken Script', version: '1', entry: 'index.js', routes: [{ path: '/broken-script' }],
    }) })));
    let attempts = 0;
    vi.spyOn(document.head, 'appendChild').mockImplementation(script => {
        attempts++;
        queueMicrotask(() => script.onerror());
        return script;
    });
    await expect(loadPluginBundle({ id: 'broken-script', entry: '/plugins/broken-script' }))
        .rejects.toThrow('Failed to load script: /plugins/broken-script/index.js');
    expect(attempts).toBe(2);
});

test('an abort during a bundle load rejects with the abort reason, not a generic error', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({
        id: 'abort-me', name: 'Abort Me', version: '1', entry: 'index.js', routes: [{ path: '/abort-me' }],
    }) })));
    vi.spyOn(document.head, 'appendChild').mockImplementation(script => {
        // aborting cleans up the handler wiring; the rejection must carry the reason
        controller.abort(new Error('navigated away'));
        return script;
    });
    await expect(loadPluginBundle({ id: 'abort-me', entry: '/plugins/abort-me' }, { signal: controller.signal }))
        .rejects.toThrow('navigated away');
});
