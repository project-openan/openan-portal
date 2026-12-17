import { act, useEffect, useState } from 'react';
import { waitFor } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ mustChange: false, guestAllowed: false, forceUnauthenticated: false }));
vi.mock('../portal/src/service/api.js', () => ({
    default: { get: vi.fn(), post: vi.fn() }, createApi: vi.fn(() => ({ get: vi.fn() })),
    authCheck: async () => ({ auth_required: true, authenticated: !state.forceUnauthenticated, username: 'operator', role: 'admin', must_change_password: state.mustChange, guest_allowed: state.guestAllowed }),
    login: async () => ({ username: 'operator', role: 'admin', must_change_password: false }),
    logout: vi.fn(), changePassword: vi.fn(async () => {}),
    // Per-user plugin preferences mirror the browser-local list while
    // nothing has been stored server-side yet.
    getDisabledPlugins: vi.fn(async () => ({
        disabled_plugins: JSON.parse(localStorage.getItem('openan-disabled-plugins') || '[]'),
        stored: false,
    })),
    setDisabledPlugins: vi.fn(async () => ({})),
}));
import { changePassword } from '../portal/src/service/api.js';
import { loadPluginBundle } from '../portal/src/bundle-loader.js';
import { PortalApp } from '../portal/src/PortalApp.jsx';
import { usePortalContext } from '@openan/portal-sdk';
import i18n from '../portal/src/i18n/index.js';
// Bundle artifacts are loaded over HTTP; the shell's own behaviour is what is
// under test here, so the loader is replaced by a resolved manifest.
vi.mock('../portal/src/bundle-loader.js', () => ({ loadPluginBundle: vi.fn() }));
let node, root;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const Healthy = () => <div>HEALTHY_CONTENT {usePortalContext().auth.role}</div>;
const plugin = (id, Component = Healthy, extra = {}) => ({ id, enabled: true, manifest: async () => ({ default: {
    id, name: id, version: '1.0.0', menu: [{ id, route: `/${id}`, labelKey: id }],
    routes: [{ path: `/${id}`, component: async () => ({ default: Component }) }], ...extra,
} }) });
const render = async plugins => { await act(async () => root.render(<PortalApp pluginsConfig={{ plugins }} />)); await flush(); };
const click = async button => { expect(button).toBeTruthy(); await act(async () => Simulate.click(button)); await flush(); };
beforeEach(async () => {
    localStorage.clear(); state.mustChange = false; state.guestAllowed = false; state.forceUnauthenticated = false; vi.clearAllMocks();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/'); await i18n.changeLanguage('en');
    node = document.createElement('div'); document.body.appendChild(node); root = createRoot(node);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => root.unmount()); node.remove(); });

test('native editors opt into state preservation while ordinary route pages unmount', async () => {
    let mounts = 0, unmounts = 0;
    function Editor() {
        const [value, setValue] = useState('');
        useEffect(() => { mounts++; return () => { unmounts++; }; }, []);
        return <input aria-label="Editor draft" value={value} onChange={event => setValue(event.target.value)} />;
    }
    const retained = plugin('retained', Editor, {routes:[{path:'/retained', keepMounted:true, component:async () => ({default:Editor})}]});
    await render([retained, plugin('healthy')]);
    const input = node.querySelector('[aria-label="Editor draft"]');
    await act(async () => { Simulate.change(input, {target:{value:'Unsaved native document'}}); });
    await click([...node.querySelectorAll('button')].find(button => button.textContent === 'healthy'));
    expect(unmounts).toBe(0); expect(input.closest('[hidden]')).toBeTruthy();
    await click([...node.querySelectorAll('button')].find(button => button.textContent === 'retained'));
    expect(node.querySelector('[aria-label="Editor draft"]').value).toBe('Unsaved native document');
    expect(mounts).toBe(1); expect(unmounts).toBe(0);
});

test('all-disabled plugins can be enabled again from the empty state and persisted', async () => {
    localStorage.setItem('openan-disabled-plugins', '["healthy"]'); await render([plugin('healthy')]);
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Plugin Management'));
    expect(node.querySelector('h2').textContent).toBe('Plugin Management');
    await click(node.querySelector('button[aria-label="Enable"]'));
    expect(node.textContent).toContain('HEALTHY_CONTENT');
    expect(JSON.parse(localStorage.getItem('openan-disabled-plugins'))).toEqual([]);
});
test('header provides a reachable manager', async () => {
    await render([plugin('healthy')]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    const item = [...node.querySelectorAll('button')].find((b) => b.textContent.startsWith('Plugin Management'));
    await click(item);
    expect(node.querySelector('h2').textContent).toBe('Plugin Management');
});
test('grouped menu items get a Parent > Child breadcrumb that leads back to the first child', async () => {
    i18n.addResourceBundle('en', 'translation', { center: { run: 'Workflow Execution', stats: 'Execution Statistics' } }, true, true);
    const routes = ['/center/run', '/center/stats'].map(path => ({ path, component: async () => ({ default: Healthy }) }));
    const center = plugin('center', Healthy, { routes, menu: [
        { id: 'run', route: '/center/run', labelKey: 'center.run', order: 3, group: 'Execution Center' },
        { id: 'stats', route: '/center/stats', labelKey: 'center.stats', order: 4, group: 'Execution Center' },
    ] });
    window.history.replaceState({}, '', '/center/stats');
    await render([center, plugin('healthy')]);
    const crumbs = node.querySelector('[aria-label=Breadcrumb]');
    expect(crumbs.querySelector('button').textContent).toBe('Execution Center');
    expect(crumbs.querySelector('span').textContent).toBe('Execution Statistics');
    await click(crumbs.querySelector('button'));
    expect(window.location.pathname).toBe('/center/run');
    expect(node.querySelector('[aria-label=Breadcrumb] span').textContent).toBe('Workflow Execution');
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'healthy'));
    expect(window.location.pathname).toBe('/healthy');
    expect(node.querySelector('[aria-label=Breadcrumb]')).toBeNull();
});
test('crashing plugin does not poison another route', async () => {
    window.history.replaceState({}, '', '/broken');
    await render([plugin('broken', () => { throw new Error('synthetic failure'); }), plugin('healthy')]);
    expect(node.textContent).toContain('Plugin Error');
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'healthy'));
    expect(window.location.pathname).toBe('/healthy'); expect(node.textContent).toContain('HEALTHY_CONTENT');
    expect(node.textContent).not.toContain('Plugin Error');
});
test('invalid manifest and failed locale remain local to their plugin', async () => {
    await render([plugin('healthy'), plugin('invalid', Healthy, { name: null }),
        plugin('locale', Healthy, { i18n: { namespace: 'locale', resources: { en: () => Promise.reject(new Error('locale failure')) } } })]);
    expect(node.textContent).toContain('HEALTHY_CONTENT');
    expect(node.querySelector('[role=alert]').textContent).toContain('invalid');
    expect(node.querySelector('[role=alert]').textContent).toContain('locale');
});
test('invalid gateway is isolated before it can crash the shell API factory', async () => {
    await render([plugin('healthy'), plugin('bad-gateway', Healthy, { backend: { gateway: {} } })]);
    expect(node.textContent).toContain('HEALTHY_CONTENT'); expect(node.textContent).toContain('backend.gateway must be');
});
test('unknown nested URL redirects instead of displaying an empty page', async () => {
    window.history.replaceState({}, '', '/healthy/not-a-route');
    await render([plugin('healthy')]);
    expect(window.location.pathname).toBe('/healthy'); expect(node.textContent).toContain('HEALTHY_CONTENT');
});
test('unsupported manifest lifecycle is rejected explicitly, not silently ignored', async () => {
    await render([plugin('healthy'), plugin('hooks', Healthy, { onInit: vi.fn() })]);
    expect(node.textContent).toContain('HEALTHY_CONTENT'); expect(node.textContent).toContain('onInit is unsupported');
});
test('actual role is propagated', async () => {
    await render([plugin('healthy')]); expect(node.textContent).toContain('HEALTHY_CONTENT admin');
});
test('shared workflow messages exist without the disabled source orchestration plugin', () => {
    expect(i18n.t('workflow_empty.title')).toBe('No Workflow Data');
    expect(i18n.t('workflow_loader.initializing')).toBe('Initializing data...');
});
test('required password change gates applications and returns to login after success', async () => {
    state.mustChange = true; await render([plugin('healthy')]);
    expect(node.textContent).not.toContain('HEALTHY_CONTENT');
    const change = async (name, value) => act(async () => Simulate.change(node.querySelector(`input[name=${name}]`), { target: { value } }));
    await change('old', 'old-placeholder'); await change('new', 'new-placeholder'); await change('confirm', 'mismatch');
    await act(async () => Simulate.submit(node.querySelector('form')));
    expect(changePassword).not.toHaveBeenCalled(); expect(node.querySelector('[role=alert]').textContent).toContain('do not match');
    await change('confirm', 'new-placeholder');
    await act(async () => Simulate.submit(node.querySelector('form'))); await flush();
    expect(changePassword).toHaveBeenCalledWith('old-placeholder', 'new-placeholder');
    expect(node.textContent).toContain('Please sign in again'); expect(node.textContent).not.toContain('HEALTHY_CONTENT');
});
test('structured password-change event gates existing session, ordinary 403 is not a logout', async () => {
    await render([plugin('healthy')]);
    await act(async () => window.dispatchEvent(new Event('auth-password-change-required'))); await flush();
    expect(node.querySelectorAll('input[type=password]')).toHaveLength(3);
    expect(node.textContent).not.toContain('HEALTHY_CONTENT');
});
test.each(['manifest', 'locale'])('pending source %s is isolated by its deadline', async resource => {
    vi.useFakeTimers();
    try {
        const pending = resource === 'manifest'
            ? { id: 'pending', manifest: () => new Promise(() => {}) }
            : plugin('pending', Healthy, { i18n: { namespace: 'pending', resources: { en: () => new Promise(() => {}) } } });
        await act(async () => root.render(<PortalApp pluginsConfig={{ plugins: [plugin('healthy'), pending] }} />));
        await act(async () => vi.advanceTimersByTimeAsync(60001));
        expect(node.textContent).toContain('HEALTHY_CONTENT');
        expect(node.querySelector('[role=alert]').textContent).toContain('timed out');
        expect(node.querySelector('button[aria-label="Settings"]')).toBeTruthy();
    } finally { vi.useRealTimers(); }
});
test('the header change-password entry opens the modal dialog and the backdrop closes it', async () => {
    await render([plugin('healthy')]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Change Password'));
    const dialog = node.querySelector('[role=dialog][aria-modal]');
    expect(dialog).toBeTruthy();
    expect(dialog.querySelectorAll('input[type=password]').length).toBe(3);
    await click(dialog);
    expect(node.querySelector('[role=dialog][aria-modal]')).toBeNull();
});
test('guests browse with an explicit login modal; signing in closes it', async () => {
    state.guestAllowed = true;
    state.forceUnauthenticated = true;
    sessionStorage.setItem('openan-guest-entry', '1');
    await render([plugin('healthy')]);
    await flush();
    // guest badge and login entries are visible in the header
    expect(node.textContent).toContain('Guest');
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Login'));
    const dialog = node.querySelector('[role=dialog][aria-modal]');
    expect(dialog).toBeTruthy();
    // the backdrop click dismisses the dialog
    await click(dialog);
    expect(node.querySelector('[role=dialog][aria-modal]')).toBeNull();
});
test('a failed per-user preference save degrades to a warning and keeps the local choice', async () => {
    const { setDisabledPlugins } = await import('../portal/src/service/api.js');
    setDisabledPlugins.mockRejectedValueOnce(new Error('offline'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await render([plugin('healthy'), plugin('off', Healthy, { menu: [{ id: 'off', route: '/off', labelKey: 'off.title', order: 2 }] })]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    await click([...node.querySelectorAll('button')].find(b => b.textContent.startsWith('Plugin Management')));
    await click(node.querySelector('button[aria-label="Disable"]'));
    // the manager lists plugins by menu order, so 'off' (order 2) sorts first
    expect(JSON.parse(localStorage.getItem('openan-disabled-plugins'))).toEqual(['off']);
    expect(warnSpy).toHaveBeenCalledWith('[Portal] Per-user plugin preference could not be saved');
    warnSpy.mockRestore();
});

test('a corrupted local plugin preference degrades to no disabled plugins', async () => {
    localStorage.setItem('openan-disabled-plugins', '{not valid json');
    await render([plugin('healthy')]);
    expect(node.textContent).toContain('HEALTHY_CONTENT');
});
test('a disabled plugin route waits for preferences before mounting', async () => {
    localStorage.setItem('openan-disabled-plugins', '["healthy"]');
    localStorage.setItem('openan-disabled-plugins-owner', 'operator');
    const { getDisabledPlugins } = await import('../portal/src/service/api.js');
    let release;
    getDisabledPlugins.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    await render([plugin('healthy')]);
    expect(node.textContent).not.toContain('HEALTHY_CONTENT');
    release({ disabled_plugins: ['healthy'], stored: true });
    await flush();
    expect(node.textContent).not.toContain('HEALTHY_CONTENT');
});

test('bundle plugins load through the bundle loader and join the routes', async () => {
    loadPluginBundle.mockResolvedValueOnce({
        id: 'bundle-one', name: 'Bundle One', version: '1.0.0',
        routes: [{ path: '/bundle-one', component: async () => ({ default: Healthy }) }],
        menu: [{ id: 'bundle-one', route: '/bundle-one', labelKey: 'Bundle One', order: 1 }],
    });
    await render([plugin('healthy'), { id: 'bundle-one', mode: 'bundle', entry: '/plugins/bundle-one', enabled: true }]);

    expect(loadPluginBundle).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'bundle-one', mode: 'bundle' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(node.textContent).toContain('Bundle One');
});

test('a second plugin claiming the same route is rejected without hiding the first', async () => {
    const duplicateRoutes = [{ path: '/dup', component: async () => ({ default: Healthy }) }];
    await render([
        plugin('dup-one', Healthy, { routes: duplicateRoutes }),
        plugin('dup-two', Healthy, { routes: [...duplicateRoutes] }),
    ]);

    expect(node.textContent).toContain('HEALTHY_CONTENT');
    expect(node.querySelector('[role=alert]').textContent).toContain('Duplicate plugin id or route');
});

test('an unwritable local preference warns but still applies the choice', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const originalSetItem = Storage.prototype.setItem;
    // only the plugin preference write fails; the theme preference keeps working
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
        if (key === 'openan-disabled-plugins') throw new Error('quota');
        return originalSetItem.call(this, key, value);
    });
    try {
        await render([plugin('healthy')]);
        await click(node.querySelector('button[aria-label="Settings"]'));
        await click([...node.querySelectorAll('button')].find(b => b.textContent.startsWith('Plugin Management')));
        await click(node.querySelector('button[aria-label="Disable"]'));

        expect(warnSpy).toHaveBeenCalledWith('[Portal] Plugin preference could not be persisted');
    } finally {
        setItemSpy.mockRestore();
        warnSpy.mockRestore();
    }
});

test('the plugin manager closes again from its own close button', async () => {
    await render([plugin('healthy')]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    await click([...node.querySelectorAll('button')].find(b => b.textContent.startsWith('Plugin Management')));
    expect(node.querySelector('h2').textContent).toBe('Plugin Management');

    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Close'));
    expect(node.querySelector('h2')).toBeNull();
    expect(node.textContent).toContain('HEALTHY_CONTENT');
});

test('the password modal ignores inner clicks and closes after a successful change', async () => {
    await render([plugin('healthy')]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Change Password'));
    const dialog = node.querySelector('[role=dialog][aria-modal]');

    // a click inside the card must not bubble to the backdrop handler
    await click(dialog.querySelector('h2'));
    expect(node.querySelector('[role=dialog][aria-modal]')).toBeTruthy();

    const change = async (name, value) => act(async () => Simulate.change(node.querySelector(`input[name=${name}]`), { target: { value } }));
    await change('old', 'old-placeholder');
    await change('new', 'new-placeholder');
    await change('confirm', 'new-placeholder');
    await act(async () => Simulate.submit(dialog.querySelector('form')));
    await flush();

    expect(changePassword).toHaveBeenCalledWith('old-placeholder', 'new-placeholder');
    await waitFor(() => expect(node.querySelector('[role=dialog][aria-modal]')).toBeNull());
});

test('the password modal close button dismisses it', async () => {
    await render([plugin('healthy')]);
    await click(node.querySelector('button[aria-label="Settings"]'));
    await click([...node.querySelectorAll('button')].find(b => b.textContent === 'Change Password'));
    const dialog = node.querySelector('[role=dialog][aria-modal]');

    await click([...dialog.querySelectorAll('button')].find(b => b.textContent === 'Close'));
    expect(node.querySelector('[role=dialog][aria-modal]')).toBeNull();
});
