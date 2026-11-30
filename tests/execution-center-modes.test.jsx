// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
//    Licensed under the Apache License, Version 2.0 (the "License"); you may
//    not use this file except in compliance with the License. You may obtain
//    a copy of the License at
//
//         http://www.apache.org/licenses/LICENSE-2.0
//
//    Unless required by applicable law or agreed to in writing, software
//    distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
//    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
//    License for the specific language governing permissions and limitations
//    under the License.

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const topology = vi.hoisted(() => ({ nodes: [], edges: [] }));
vi.mock('@openan/shared-workflow', async () => {
    const { createElement } = await import('react');
    return {
        UnifiedWorkflow: () => createElement('div', { 'data-testid': 'workflow-view' }),
        transformWorkflowToReactFlow: () => topology,
    };
});
vi.mock('../plugins/execution-center/src/execution_statistics/index.jsx', async () => {
    const { createElement } = await import('react');
    return { default: () => createElement('div', { 'data-testid': 'statistics-view' }) };
});
import ExecutionCenter from '../plugins/execution-center/src/index.jsx';
import manifest from '../plugins/execution-center/plugin.manifest.js';
import { PortalProvider } from '@openan/portal-sdk';
import { createApi } from '../portal/src/service/api.js';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import executionEn from '../plugins/execution-center/src/locales/en.json';

let node, root, streams, api;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
const click = async element => { expect(element).toBeTruthy(); await act(async () => Simulate.click(element)); await flush(); };
const button = label => [...node.querySelectorAll('button')].find(b => b.textContent.trim() === label);
const named = label => [...node.querySelectorAll('span')].find(span => span.textContent === label);
const workflows = [
    { workflow_id: 'wf-alpha', name: 'Alpha Flow', tags: ['ran'], created_at: '2026-11-01T00:00:00Z', status: 'active' },
    { workflow_id: 'wf-beta', name: 'Beta Flow', tags: [], created_at: '2026-11-02T00:00:00Z', status: 'active' },
];
const mount = async ({ router, list = workflows, pathname = '/execution' } = {}) => {
    window.history.replaceState({}, '', pathname);
    api = createApi('/api/orchestrate');
    api.get = vi.fn(async url => {
        if (url.endsWith('/agent-cards')) return { status: 'success', data: [{ name: 'workbench' }] };
        if (url.endsWith('/workflows')) return { status: 'success', data: list, pagination: { has_more: false } };
        if (url.endsWith('/workflows/wf-alpha')) return { status: 'success', data: { id: 'wf-alpha' } };
        return { status: 'success', data: [] };
    });
    api.post = vi.fn(async () => ({ status: 'success', data: [] }));
    await act(async () => root.render(
        <PortalProvider value={{ theme: { isDark: false }, api, router }}>
            <ExecutionCenter />
        </PortalProvider>));
    await flush();
};
const listCalls = () => api.get.mock.calls.filter(([url]) => url.endsWith('/workflows')).length;
const selectAlpha = () => click(named('Alpha Flow').closest('.group'));

beforeEach(async () => {
    localStorage.clear(); streams = []; HTMLElement.prototype.scrollTo = vi.fn();
    topology.nodes = [ { id: 'step-1', type: 'agentNode', data: { agent: 'leader' } }, { id: 'step-2', type: 'agentNode', data: { agent: 'analyst' } } ];
    topology.edges = [];
    vi.stubGlobal('EventSource', class {
        constructor(url) { this.url = url; this.close = vi.fn(); streams.push(this); }
    });
    registerPluginI18n('execution-center', { en: executionEn }); await i18n.changeLanguage('en');
    node = document.createElement('div'); document.body.appendChild(node); root = createRoot(node);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => root.unmount()); node.remove(); });

test('the manifest registers both routes under one grouped menu', async () => {
    expect(manifest.version).toBe('0.2.4');
    expect(manifest.menu.map(item => [item.route, item.group])).toEqual([['/execution', 'Execution Center'], ['/execution-stats', 'Execution Center']]);
    expect(manifest.routes.map(route => [route.path, route.menuId])).toEqual([['/execution', 'execution'], ['/execution-stats', 'execution-stats']]);
    expect(manifest.menu.every(item => item.labelKey.startsWith('execution-center:') && item.icon)).toBe(true);
    for (const route of manifest.routes) expect((await route.component()).default).toBe(ExecutionCenter);
});

test('the portal route selects the statistics sub-view', async () => {
    await mount({ router: { location: { pathname: '/execution-stats' } } });
    expect(node.querySelector('[data-testid=statistics-view]')).toBeTruthy();
    expect(button('All')).toBeUndefined();
    expect(button('Fuzzy')).toBeUndefined();
});

test('the execution sub-view is the default and no longer renders an in-page header', async () => {
    await mount({ router: { location: { pathname: '/execution' } } });
    expect(node.querySelector('[data-testid=statistics-view]')).toBeNull();
    expect(button('All')).toBeTruthy();
    expect(button('Fuzzy')).toBeTruthy();
    expect(node.querySelector('h1')).toBeNull();
    expect(button('Execution Statistics')).toBeUndefined();
});

test('without a router in the portal context the window location decides', async () => {
    await mount({ pathname: '/execution-stats' });
    expect(node.querySelector('[data-testid=statistics-view]')).toBeTruthy();
});

test('all-workflows mode lists every workflow and refreshes on demand', async () => {
    localStorage.setItem('execution_search_mode', 'all');
    await mount();
    expect(node.textContent).toContain('Alpha Flow');
    expect(node.textContent).toContain('Beta Flow');
    expect(node.textContent).toContain('2 total');
    expect(node.textContent).toContain('Showing all workflows');
    expect(node.querySelector('input[type=text]')).toBeNull();
    expect(button('Match')).toBeUndefined();
    const before = listCalls();
    await click(button('Refresh'));
    expect(listCalls()).toBe(before + 1);
});

test('an empty orchestration center explains itself in all-workflows mode', async () => {
    localStorage.setItem('execution_search_mode', 'all');
    await mount({ list: [] });
    expect(node.textContent).toContain('No matching workflow found');
    expect(node.textContent).toContain('No workflows in the orchestration center yet');
});

test('a failing list request surfaces the match error', async () => {
    localStorage.setItem('execution_search_mode', 'all');
    await mount();
    api.get.mockImplementation(async url => {
        if (url.endsWith('/workflows')) throw new Error('synthetic outage');
        return { status: 'success', data: [] };
    });
    await click(button('Refresh'));
    expect(node.textContent).toContain('Match request failed.');
});

test('switching modes persists the choice and restores the fuzzy intent box', async () => {
    await mount();
    expect(button('Dispatch')).toBeTruthy();
    await click(button('All'));
    expect(localStorage.getItem('execution_search_mode')).toBe('all');
    expect(node.textContent).toContain('Alpha Flow');
    expect(button('Execute')).toBeTruthy();
    await click(button('Fuzzy'));
    expect(localStorage.getItem('execution_search_mode')).toBe('fuzzy');
    expect(node.querySelector('input[type=text]').placeholder).toBe('Please input your intent...');
    expect(node.textContent).toContain('Search for workflows...');
    expect(node.textContent).toContain('Enter an intent to start searching');
    expect(button('Execute')).toBeUndefined();
});

test('outside fuzzy mode the action executes the selected workflow instead of dispatching', async () => {
    localStorage.setItem('execution_search_mode', 'all');
    await mount();
    const idle = button('Execute');
    expect(idle.disabled).toBe(true);
    expect(idle.getAttribute('title')).toBe('Select a workflow to execute');
    await selectAlpha();
    expect(button('Execute').disabled).toBe(false);
    await click(button('Execute'));
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toContain('psop_id=wf-alpha');
    expect(api.post).not.toHaveBeenCalled();
});

test('preview tabs switch between the workflow view and the interaction topology', async () => {
    await mount();
    expect(button('Workflow Preview')).toBeTruthy();
    await click(button('Interaction'));
    expect(node.textContent).toContain('Select or search a workflow to start executing');
    expect(node.textContent).not.toContain('Interaction Hub');
    await click(button('All'));
    await selectAlpha();
    expect(node.textContent).toContain('Interaction Hub');
    expect(node.textContent).toContain('analyst');
    expect(node.querySelector('[data-testid=workflow-view]')).toBeNull();
    await click(button('Workflow Preview'));
    expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
    expect(node.textContent).not.toContain('Interaction Hub');
});
