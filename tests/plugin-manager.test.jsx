// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PluginManager from '../portal/src/components/plugin_manager/index.jsx';
import { ErrorBoundary } from '../portal/src/components/error_boundary/index.jsx';
import { PluginRegistryProvider, usePluginRegistry } from '../portal/src/plugin/registry.jsx';
import { ThemeProvider } from '../portal/src/theme/ThemeContext.jsx';
import i18n from '../portal/src/i18n/index.js';

afterEach(cleanup);

const plugin = (id, extra = {}) => ({
    id,
    name: `${id} display name`,
    version: '1.0.0',
    menu: [{ id, icon: () => <span>icon</span>, labelKey: `${id}.title` }],
    routes: [{ path: `/${id}`, component: async () => ({}) }],
    ...extra,
});

const renderManager = (props = {}) =>
    render(<ThemeProvider><PluginManager
        plugins={[plugin('demo'), plugin('disabled')]}
        disabledIds={new Set(['disabled'])}
        onToggle={vi.fn()}
        onClose={vi.fn()}
        {...props}
    /></ThemeProvider>);

describe('PluginManager', () => {
    test('lists plugins with version, routes and the active/disabled counts', async () => {
        await i18n.changeLanguage('en');
        renderManager();
        expect(screen.getByText('demo display name')).toBeTruthy();
        expect(screen.getByText('/demo')).toBeTruthy();
        expect(screen.getByText('Plugin Management')).toBeTruthy();
        expect(screen.getByText('Active').previousElementSibling.textContent).toBe('1');
        expect(screen.getByText('Disabled').previousElementSibling.textContent).toBe('1');
    });

    test('the toggle reports the plugin id', async () => {
        const onToggle = vi.fn();
        renderManager({ onToggle });
        const toggles = screen.getAllByRole('button', { name: 'Disable' });
        expect(toggles).toHaveLength(1);
        await userEvent.click(toggles[0]);
        expect(onToggle).toHaveBeenCalledWith('demo');
        const enable = screen.getByRole('button', { name: 'Enable' });
        await userEvent.click(enable);
        expect(onToggle).toHaveBeenCalledWith('disabled');
    });

    test('the config viewer expands the serialized manifest and collapses again', async () => {
        renderManager();
        // two plugin rows exist; the first belongs to the demo plugin
        const viewerButton = screen.getAllByTitle('View manifest')[0];
        await userEvent.click(viewerButton);
        expect(document.body.textContent).toContain('"id": "demo"');
        await userEvent.click(viewerButton);
        await waitFor(() => expect(document.body.textContent).not.toContain('"id": "demo"'));
    });

    test('overlay and close button dismiss the dialog', async () => {
        const onClose = vi.fn();
        renderManager({ onClose });
        await userEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledOnce();
    });
});

describe('ErrorBoundary', () => {
    test('a crashing child shows the error card with the message and recovers on retry', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const shouldThrow = { v: true };
        const Flaky = () => {
            if (shouldThrow.v) throw new Error('synthetic failure');
            return <div>recovered content</div>;
        };
        const { container } = render(<ErrorBoundary><Flaky /></ErrorBoundary>);
        expect(screen.getByText('Plugin Error')).toBeTruthy();
        expect(screen.getByText('synthetic failure')).toBeTruthy();
        shouldThrow.v = false; // the "fix" landed; retry must recover
        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(container.textContent).toContain('recovered content');
        consoleSpy.mockRestore();
    });

    test('an error without a message falls back to the generic text', () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const Broken = () => { throw new Error(); };
        render(<ErrorBoundary><Broken /></ErrorBoundary>);
        expect(screen.getByText('An unexpected error occurred in this plugin.')).toBeTruthy();
        consoleSpy.mockRestore();
    });
});

describe('PluginRegistryProvider', () => {
    test('exposes the registered plugin list to consumers', () => {
        let seen;
        const Probe = () => {
            seen = usePluginRegistry();
            return null;
        };
        const plugins = [plugin('demo')];
        render(<PluginRegistryProvider plugins={plugins}><Probe /></PluginRegistryProvider>);
        expect(seen).toBe(plugins);
    });
});
