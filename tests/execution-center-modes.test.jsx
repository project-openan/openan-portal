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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
const topology = vi.hoisted(() => ({ nodes: [], edges: [] }));
vi.mock('@openan/shared-workflow', async () => {
    const { createElement } = await import('react');
    return {
        UnifiedWorkflow: props => createElement('div', { 'data-testid': 'workflow-view' },
            createElement('button', {
                type: 'button', 'data-action': 'select-node',
                onClick: () => props.onSelectChange?.({ id: 'step-2', data: { agent: 'analyst' } }),
            }, 'select-node'),
            createElement('button', {
                type: 'button', 'data-action': 'clear-node',
                onClick: () => props.onSelectChange?.(null),
            }, 'clear-node')),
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
const mount = async ({ router, list = workflows, pathname = '/execution', get, post } = {}) => {
    window.history.replaceState({}, '', pathname);
    api = createApi('/api/orchestrate');
    api.get = vi.fn(get ?? (async url => {
        if (url.endsWith('/agent-cards')) return { status: 'success', data: [{ name: 'workbench' }] };
        if (url.endsWith('/workflows')) return { status: 'success', data: list, pagination: { has_more: false } };
        if (url.endsWith('/workflows/wf-alpha')) return { status: 'success', data: { id: 'wf-alpha' } };
        return { status: 'success', data: [] };
    }));
    api.post = vi.fn(post ?? (async () => ({ status: 'success', data: [] })));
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

/* ──────────────────────────────────────────────────────────────────
 * Shell control surface: fuzzy matching, streams, exact search, history
 * and the panel controls.
 * ────────────────────────────────────────────────────────────────── */

const matchInput = () => node.querySelector('input[type=text]');
const wait = ms => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const typeIntent = async value => {
    const input = matchInput();
    expect(input).toBeTruthy();
    await act(async () => Simulate.change(input, { target: { value } }));
    await flush();
};
const send = async payload => {
    await act(async () => streams.at(-1).onmessage({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) }));
    await flush();
};
const historyRows = () => [...node.querySelectorAll('.group.relative.p-3')];
const fixedDialog = () => [...node.querySelectorAll('div.fixed')].at(-1);

describe('fuzzy matching', () => {
    test('several matches open a chooser whose pick becomes the selection', async () => {
        const candidates = [
            { workflow_id: 'wf-1', name: 'Candidate One', description: 'first', score: 0.91, tags: ['alpha'] },
            { workflow_id: 'wf-2', name: 'Candidate Two', score: 0.55 },
            { workflow_id: 'wf-3', name: 'Candidate Three', score: 0.2 },
        ];
        await mount({
            post: async url => (url.endsWith('/retrieve-topn-by-intent')
                ? { status: 'success', data: candidates }
                : { status: 'success', data: [] }),
        });
        await typeIntent('show me flows');
        await click(button('Match'));

        expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/retrieve-topn-by-intent', {
            user_intent: 'show me flows',
            top_n: 3,
        });
        expect(node.textContent).toContain('Select the correct workflow');
        expect(node.textContent).toContain('91%');
        expect(node.textContent).toContain('55%');
        expect(node.textContent).toContain('20%');
        expect(node.textContent).toContain('alpha');

        // the backdrop dismisses the chooser without selecting anything
        const backdrop = [...node.querySelectorAll('div')].find(div => div.className.includes('inset-0 bg-black/50'));
        await act(async () => Simulate.click(backdrop));
        await flush();
        expect(node.textContent).not.toContain('Select the correct workflow');
        expect(button('Execute')).toBeUndefined(); // still in fuzzy mode

        // the cancel button dismisses it as well
        await click(button('Match'));
        const panel = node.querySelector('[class*="w-[560px]"]');
        await act(async () => Simulate.click(panel.querySelectorAll('button')[panel.querySelectorAll('button').length - 1]));
        await flush();
        expect(node.textContent).not.toContain('Select the correct workflow');

        // choosing a candidate selects it and shows it on the canvas
        await click(button('Match'));
        await click([...node.querySelectorAll('button')].find(element => element.textContent.includes('Candidate Two')));
        expect(node.textContent).not.toContain('Select the correct workflow');
        expect(node.textContent).toContain('Candidate Two');
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
    });

    test('a single match is selected automatically and its detail is fetched', async () => {
        await mount({
            post: async url => (url.endsWith('/retrieve-topn-by-intent')
                ? { status: 'success', data: [{ workflow_id: 'wf-alpha', name: 'Alpha Flow', tags: [] }] }
                : { status: 'success', data: [] }),
        });
        await typeIntent('alpha');
        await click(button('Match'));

        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/workflows/wf-alpha');
    });

    test('no match reports an error that can be dismissed', async () => {
        await mount({ post: async () => ({ status: 'success', data: [] }) });
        await typeIntent('nothing matches this');
        await click(button('Match'));

        expect(node.textContent).toContain('No matching workflow found');
        const toast = node.querySelector('div.absolute.top-4');
        await act(async () => Simulate.click(toast.querySelector('button')));
        await flush();
        expect(node.textContent).not.toContain('No matching workflow found');
    });

    test('a rejected match request reports the failure', async () => {
        await mount({ post: async () => { throw new Error('match outage'); } });
        await typeIntent('will fail');
        await click(button('Match'));

        expect(node.textContent).toContain('Match request failed.');
        expect(console.error).toHaveBeenCalledWith('Failed to match workflows:', expect.any(Error));
    });

    test('pressing Enter in the intent box runs the match', async () => {
        await mount();
        await typeIntent('enter intent');
        await act(async () => Simulate.keyDown(matchInput(), { key: 'Enter' }));
        await flush();

        expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/retrieve-topn-by-intent', expect.objectContaining({
            user_intent: 'enter intent',
        }));
    });
});

describe('dispatch stream', () => {
    test('the started workflow is shown, psop updates are parsed and re-dispatch replaces the stream', async () => {
        await mount();
        await typeIntent('dispatch me');
        await click(button('Dispatch'));

        expect(streams).toHaveLength(1);
        expect(streams[0].url).toContain('/dispatch?intent=dispatch%20me&agent_name=workbench');

        await send({ type: 'start', data: { workflow: 'Dispatch Workflow' } });
        expect(node.textContent).toContain('Dispatch Workflow');

        await send({ type: 'psop_update', data: { psop: JSON.stringify({ id: 'psop-1' }) } });
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
        await send({ type: 'psop_update', data: { psop: { id: 'psop-2' } } });
        await send({ type: 'psop_update', data: { psop: '{bad json' } });
        expect(console.error).toHaveBeenCalledWith('Failed to parse psop_update data:', expect.any(Error));

        await send({ type: 'complete', data: {} });
        expect(node.textContent).toContain('Completed');

        // the dispatch card's play button starts a fresh dispatch and closes the old stream
        const dispatchCard = named('Dispatch Workflow').closest('.group');
        await click(dispatchCard.querySelector('button'));
        expect(streams[0].close).toHaveBeenCalled();
        expect(streams).toHaveLength(2);
    });

    test('a failed agent-card lookup is logged and dispatch stays disabled', async () => {
        await mount({
            get: async url => {
                if (url.endsWith('/agent-cards')) throw new Error('cards down');
                if (url.endsWith('/workflows')) return { status: 'success', data: workflows, pagination: { has_more: false } };
                return { status: 'success', data: [] };
            },
        });
        await flush();

        expect(console.error).toHaveBeenCalledWith('Failed to fetch agent cards:', expect.any(Error));
        expect(button('Dispatch').disabled).toBe(true); // no host agent was selected
    });
});

describe('execution stream', () => {
    test('starting an execution closes the previous stream and the running row stops it', async () => {
        await mount();
        await typeIntent('first run');
        await click(button('Dispatch'));
        expect(streams).toHaveLength(1);

        await click(button('All'));
        await selectAlpha();
        await click(button('Execute'));
        // startExecution replaced the dispatch stream
        expect(streams[0].close).toHaveBeenCalled();
        expect(streams).toHaveLength(2);

        await send({ type: 'psop_update', data: { psop: JSON.stringify({ id: 'psop-live' }) } });
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
        await send({ type: 'psop_update', data: { psop: '{bad json' } });
        expect(console.error).toHaveBeenCalledWith('Failed to parse psop_update data:', expect.any(Error));

        // while the workflow runs its row button cancels the execution
        const row = named('Alpha Flow').closest('.group');
        await click(row.querySelector('button'));
        expect(streams[1].close).toHaveBeenCalled();
        expect(node.textContent).toContain('Execution cancelled');
    });

    test('a failing workflow detail request is logged and leaves the canvas empty', async () => {
        localStorage.setItem('execution_search_mode', 'all');
        await mount();
        api.get.mockImplementation(async url => {
            if (url.endsWith('/workflows')) return { status: 'success', data: workflows, pagination: { has_more: false } };
            if (url.includes('/workflows/')) throw new Error('detail down');
            return { status: 'success', data: [] };
        });
        await selectAlpha();
        await flush();

        expect(console.error).toHaveBeenCalledWith('Failed to fetch workflow detail:', expect.any(Error));
        // the failure is logged rather than shown as a match error, and the shell keeps working
        expect(node.textContent).not.toContain('Match request failed.');
        expect(node.textContent).toContain('Alpha Flow');
    });
});

describe('exact search', () => {
    test('tag and workflow-id filters narrow the list and a unique match is auto-selected', async () => {
        await mount();
        await click(button('Exact'));
        expect(matchInput().placeholder).toBe('Search by workflow name...');
        await click(button('Filters'));
        await flush();

        // the tags loaded on mount become filter chips
        expect(button('ran')).toBeTruthy();
        await click(button('ran'));
        await wait(350);
        expect(node.textContent).toContain('Alpha Flow');
        expect(node.textContent).not.toContain('Beta Flow');
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();

        // removing the tag stops filtering; a workflow id narrows to the other flow
        await click(button('ran'));
        const idInput = node.querySelector('input[placeholder="Enter workflow ID..."]');
        await act(async () => Simulate.change(idInput, { target: { value: 'wf-beta' } }));
        await wait(350);
        expect(node.textContent).toContain('Beta Flow');
        expect(node.textContent).not.toContain('Alpha Flow');

        // a name that matches both flows leaves the action disabled until one is picked
        await act(async () => Simulate.change(idInput, { target: { value: '' } }));
        await act(async () => Simulate.change(matchInput(), { target: { value: 'Flow' } }));
        await wait(350);
        expect(node.textContent).toContain('Alpha Flow');
        expect(node.textContent).toContain('Beta Flow');
        expect(button('Execute').disabled).toBe(true);
    });

    test('status and date filters narrow the list and Clear resets every filter', async () => {
        await mount();
        await click(button('Exact'));
        await click(button('Filters'));
        await flush();

        // the fixture workflows are "active", so a success filter matches nothing
        const statusSelect = node.querySelectorAll('select')[1];
        await act(async () => Simulate.change(statusSelect, { target: { value: 'success' } }));
        await wait(350);
        expect(node.textContent).toContain('No matching workflow found');

        await click(button('Clear'));
        expect(node.querySelectorAll('select')[1].value).toBe('');
        expect(node.querySelector('input[placeholder="Enter workflow ID..."]').value).toBe('');

        // both workflows started after the "from" date but before the "to" date
        const dateInputs = node.querySelectorAll('input[type=date]');
        await act(async () => Simulate.change(dateInputs[0], { target: { value: '2026-01-01' } }));
        await wait(350);
        expect(node.textContent).toContain('Alpha Flow');
        expect(node.textContent).toContain('Beta Flow');

        await act(async () => Simulate.change(dateInputs[1], { target: { value: '2026-01-01' } }));
        await wait(350);
        expect(node.textContent).toContain('No matching workflow found');
    });

    test('a failing exact search reports the failure', async () => {
        await mount();
        await click(button('Exact'));
        api.get.mockImplementation(async url => {
            if (url.endsWith('/workflows')) throw new Error('exact outage');
            return { status: 'success', data: [] };
        });

        await act(async () => Simulate.change(matchInput(), { target: { value: 'Alpha' } }));
        await wait(350);
        expect(console.error).toHaveBeenCalledWith('Exact search failed:', expect.any(Error));
        expect(node.textContent).toContain('Match request failed.');
    });

    test('an invalid workflow-list payload is rejected and reported', async () => {
        localStorage.setItem('execution_search_mode', 'all');
        await mount({
            get: async url => {
                if (url.endsWith('/agent-cards')) return { status: 'success', data: [{ name: 'workbench' }] };
                if (url.endsWith('/workflows')) return { status: 'success', data: { not: 'an array' } };
                return { status: 'success', data: [] };
            },
        });
        await wait(50);

        expect(console.error).toHaveBeenCalledWith('Failed to load all workflows:', expect.any(Error));
        expect(node.textContent).toContain('Match request failed.');
    });
});

describe('history', () => {
    const historyRecords = [
        { execution_id: 'e1', psop_name: 'Alpha Flow', status: 'success', started_at: '2026-11-01T00:00:00Z' },
        { execution_id: 'e2', status: 'failed', error: 'agent crashed' },
        { execution_id: 'e3', psop_id: 'wf-c', status: 'running' },
        { execution_id: 'e4', psop_id: 'wf-d', status: 'archived' },
    ];
    const historyDetail = {
        status: 'success',
        data: {
            psop_id: 'wf-alpha',
            final_psop: { id: 'psop-history' },
            events: [
                { type: 'step_start', data: { step: 'Receive' }, timestamp: 1 },
                { type: 'noise', data: {}, timestamp: 2 },
                { type: 'complete', data: {}, timestamp: 3 },
            ],
        },
    };
    const historyGet = async url => {
        if (url.endsWith('/agent-cards')) return { status: 'success', data: [{ name: 'workbench' }] };
        if (url.endsWith('/execution-records')) return { status: 'success', data: historyRecords };
        if (url.includes('/execution-records/')) return historyDetail;
        if (url.endsWith('/workflows')) return { status: 'success', data: [], pagination: { has_more: false } };
        return { status: 'success', data: [] };
    };

    test('lists records with their statuses, opens a filtered detail and deletes after confirmation', async () => {
        await mount({ get: historyGet });
        api.delete = vi.fn(async () => ({ status: 'success', data: null }));
        await click(button('History'));
        await flush();

        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/execution-records');
        expect(node.textContent).toContain('Alpha Flow');
        expect(node.textContent).toContain('Success');
        expect(node.textContent).toContain('Failed');
        expect(node.textContent).toContain('Running');
        expect(node.textContent).toContain('archived');
        expect(node.textContent).toContain('agent crashed');

        // opening a record replays only the displayable events and loads its final psop
        await click(historyRows().find(row => row.textContent.includes('Alpha Flow')));
        await flush();
        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/execution-records/e1');
        expect(node.textContent).toContain('Receive');
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();

        // deleting asks first; cancelling leaves the record in place
        const alphaRow = () => historyRows().find(row => row.textContent.includes('Alpha Flow'));
        await click(alphaRow().querySelector('button'));
        expect(node.textContent).toContain('Delete Execution Record');
        expect([...fixedDialog().querySelectorAll('button')].map(item => item.textContent.trim())).toEqual(['Cancel', 'Delete']);
        expect(node.textContent).not.toContain('COMMON.');
        await act(async () => Simulate.click(fixedDialog().querySelectorAll('button')[0]));
        await flush();
        expect(node.textContent).not.toContain('Delete Execution Record');
        expect(api.delete).not.toHaveBeenCalled();

        // confirming deletes the record and removes it from the list
        await click(alphaRow().querySelector('button'));
        await act(async () => Simulate.click(fixedDialog().querySelectorAll('button')[1]));
        await flush();
        expect(api.delete).toHaveBeenCalledWith('/rest/v1/orchestrate/execution-records/e1');
        expect(historyRows().some(row => row.textContent.includes('Alpha Flow'))).toBe(false);

        // switching back to the match tab restores the workflow picker
        const matchTabs = [...node.querySelectorAll('button')].filter(element => element.textContent.trim() === 'Match');
        await click(matchTabs[matchTabs.length - 1]);
        expect(node.textContent).toContain('Search for workflows...');
    });

    test('a failing history list is logged and shows the empty state', async () => {
        await mount({
            get: async url => {
                if (url.endsWith('/execution-records')) throw new Error('history down');
                if (url.endsWith('/agent-cards')) return { status: 'success', data: [] };
                return { status: 'success', data: [] };
            },
        });
        await click(button('History'));
        await flush();

        expect(console.error).toHaveBeenCalledWith('Failed to load execution records:', expect.any(Error));
        expect(node.textContent).toContain('No execution history');
    });

    test('a failing history detail is reported to the user', async () => {
        await mount({
            get: async url => {
                if (url.endsWith('/execution-records')) return { status: 'success', data: historyRecords };
                if (url.includes('/execution-records/')) throw new Error('detail down');
                if (url.endsWith('/agent-cards')) return { status: 'success', data: [] };
                return { status: 'success', data: [] };
            },
        });
        await click(button('History'));
        await click(historyRows().find(row => row.textContent.includes('Alpha Flow')));
        await flush();

        expect(console.error).toHaveBeenCalledWith('Failed to load execution record detail:', expect.any(Error));
        expect(node.textContent).toContain('Failed to load history record');
    });

    test('a failing delete is logged and closes the dialog', async () => {
        await mount({ get: historyGet });
        api.delete = vi.fn(async () => { throw new Error('delete down'); });
        await click(button('History'));
        await click(historyRows().find(row => row.textContent.includes('Alpha Flow')).querySelector('button'));
        await act(async () => Simulate.click(fixedDialog().querySelectorAll('button')[1]));
        await flush();

        expect(console.error).toHaveBeenCalledWith('Failed to delete execution record:', expect.any(Error));
        expect(node.textContent).not.toContain('Delete Execution Record');
    });
});

describe('panel controls', () => {
    test('agent and canvas-node selection feed the shell without breaking the preview', async () => {
        localStorage.setItem('execution_search_mode', 'all');
        await mount();
        await selectAlpha();

        const agentSelect = node.querySelectorAll('select')[0];
        await act(async () => Simulate.change(agentSelect, { target: { value: 'workbench' } }));
        expect(agentSelect.value).toBe('workbench');

        await click(button('select-node'));
        await click(button('clear-node'));
        expect(node.querySelector('[data-testid=workflow-view]')).toBeTruthy();
    });

    test('the execution summary section expands and collapses', async () => {
        await mount();
        expect(node.textContent).not.toContain('Summary content coming soon');
        await click(button('Execution Summary'));
        expect(node.textContent).toContain('Summary content coming soon');
        await click(button('Execution Summary'));
        expect(node.textContent).not.toContain('Summary content coming soon');
    });

    test('the left workflow panel collapses and expands again', async () => {
        const leftPanel = () => node.querySelector('[class*="w-[280px]"]');
        await mount();
        expect(leftPanel()).toBeTruthy();
        await click(node.querySelector('button[title="Collapse Panel"]'));
        expect(leftPanel()).toBeNull();
        await click(node.querySelectorAll('button[title="Expand Panel"]')[0]);
        expect(leftPanel()).toBeTruthy();
    });

    test('the log panel expands over an overlay and collapses when the overlay is clicked', async () => {
        await mount();
        await click(node.querySelector('button[title="Expand Panel"]'));
        const overlay = node.querySelector('div.fixed.inset-0');
        expect(overlay).toBeTruthy();
        await act(async () => Simulate.click(overlay));
        await flush();
        expect(node.querySelector('div.fixed.inset-0')).toBeNull();
    });

    test('scrolling away from the bottom reveals Sync, which re-enables auto-scroll', async () => {
        await mount();
        const log = node.querySelector('div.p-4.custom-scrollbar');
        Object.defineProperties(log, {
            scrollTop: { configurable: true, value: 0 },
            scrollHeight: { configurable: true, value: 1200 },
            clientHeight: { configurable: true, value: 300 },
        });
        await act(async () => { log.dispatchEvent(new Event('scroll', { bubbles: true })); });
        await flush();

        const sync = button('Sync');
        expect(sync).toBeTruthy();
        await click(sync);
        expect(button('Sync')).toBeUndefined();
    });
});
