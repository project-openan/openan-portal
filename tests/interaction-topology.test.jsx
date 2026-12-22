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
import { afterEach, beforeEach, expect, test } from 'vitest';
import InteractionTopology from '../plugins/execution-center/src/interaction_topology/index.jsx';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import executionEn from '../plugins/execution-center/src/locales/en.json';

let node, root;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
const agent = (id, data) => ({ id, type: 'agentNode', data });
const messages = (name, count) => Array.from({ length: count }, () => ({ type: 'agent_request', data: { agent: name } }));
const render = async props => {
    await act(async () => root.render(<InteractionTopology nodes={[]} events={[]} isDark={false} isRunning={false} {...props} />));
    await flush();
};
const text = element => element.textContent;
// The hub and the satellite cards are the only elements centred on their own midpoint.
const cards = () => [...node.querySelectorAll('div')].filter(div => div.className.includes('-translate-y-1/2'));
const channels = () => [...node.querySelectorAll('svg line')];

beforeEach(async () => {
    registerPluginI18n('execution-center', { en: executionEn }); await i18n.changeLanguage('en');
    node = document.createElement('div'); document.body.appendChild(node); root = createRoot(node);
});
afterEach(async () => { await act(async () => root.unmount()); node.remove(); });

test('renders a localized empty state when no agent step is selected', async () => {
    await render();
    expect(node.textContent).toContain('Interaction');
    expect(node.textContent).toContain('Select or search a workflow to start executing');
    expect(node.textContent).not.toContain('execution.');
    expect(cards()).toEqual([]);
});

test('without a declared host the first step with agents is the hub and every other agent orbits it', async () => {
    await render({
        nodes: [
            agent('step-2', { agent: 'analyst' }),
            agent('step-1', { agent: 'leader', subtasks: [{ agent: 'leader' }, { agent: 'planner' }] }),
            { id: 'note', type: 'note', data: { agent: 'ignored' } },
        ],
        events: [...messages('leader', 2), ...messages('analyst', 1), { type: 'other', data: { agent: 'ignored' } }],
    });
    const [hub, ...others] = cards();
    expect(text(hub)).toContain('Interaction Hub');
    expect(text(hub)).toContain('leader');
    expect(text(hub)).toContain('2 messages');
    expect(others.map(text)).toEqual([expect.stringContaining('analyst')]);
    expect(text(others[0])).toContain('1 messages');
    expect(channels()).toHaveLength(1);
    expect(node.textContent).toContain('No workflow host declared; the first step with agents is shown as the hub');
    expect(node.textContent).not.toContain('planner');
    expect(node.textContent).not.toContain('ignored');
    expect(node.querySelector('.animate-pulse')).toBeNull();
});

test('the SelfLoop workflow host is the hub instead of the first diagnosis step', async () => {
    await render({
        nodes: [
            agent('diagnosis_city1', { type: 'AllSuccess', subtasks: [{ agent: 'SPN Domain Agent City1' }] }),
            agent('diagnosis_city2', { type: 'AllSuccess', subtasks: [{ agent: 'SPN Domain Agent City2' }] }),
            agent('merge_analysis', { type: 'SelfLoop', subtasks: [{ agent: 'Host Agent' }] }),
        ],
        events: [...messages('SPN Domain Agent City1', 2), ...messages('SPN Domain Agent City2', 1)],
    });
    const [hub, ...others] = cards();
    expect(text(hub)).toContain('Interaction Hub');
    expect(text(hub)).toContain('Host Agent');
    expect(others.map(text)).toEqual([
        expect.stringContaining('SPN Domain Agent City1'),
        expect.stringContaining('SPN Domain Agent City2'),
    ]);
    expect(channels()).toHaveLength(2);
    expect(node.textContent).toContain('The workflow host is the Interaction Hub; message counts follow execution events');
});

test('a declared workflow_host wins over the SelfLoop fallback', async () => {
    await render({
        workflowHost: 'Transport Workbench Agent',
        nodes: [
            agent('diagnosis_city1', { type: 'AllSuccess', subtasks: [{ agent: 'SPN Domain Agent City1' }] }),
            agent('merge_analysis', { type: 'SelfLoop', subtasks: [{ agent: 'Fallback Host' }] }),
            agent('summary', { type: 'AllSuccess', subtasks: [{ agent: 'Transport Workbench Agent' }] }),
        ],
    });
    const [hub, ...others] = cards();
    expect(text(hub)).toContain('Transport Workbench Agent');
    expect(others.map(text)).toEqual([
        expect.stringContaining('SPN Domain Agent City1'),
        expect.stringContaining('Fallback Host'),
    ]);
    expect(channels()).toHaveLength(2);
});

test('satellites are spread evenly and channels follow the theme', async () => {
    await render({
        nodes: [agent('step-1', { agent: 'solo' }), agent('step-3', { agent: 'late' }), agent('step-2', { agent: 'early' })],
        isDark: true,
        isRunning: true,
    });
    const [hub, ...others] = cards();
    expect(text(hub)).toContain('solo');
    expect(others.map(text)).toEqual([expect.stringContaining('early'), expect.stringContaining('late')]);
    expect(others[0].style.left).toBe('50%');
    expect(others[0].style.top).toBe('12%');
    expect(others[1].style.top).toBe('88%');
    expect(channels().map(line => line.getAttribute('stroke'))).toEqual(['#3b82f6', '#3b82f6']);
    expect(hub.querySelector('.animate-pulse')).not.toBeNull();
    expect(others[0].querySelector('.w-8').className).toMatch(/bg-(blue|purple|teal|orange|pink|emerald|indigo|cyan)-500/);
});

test('a step without an agent name is skipped and non-numeric ids sort last', async () => {
    await render({ nodes: [agent('zz', { agent: 'last' }), agent('step-1', {}), agent('step-2', { agent: 'first' })] });
    const [hub, ...others] = cards();
    expect(text(hub)).toContain('first');
    expect(others.map(text)).toEqual([expect.stringContaining('last')]);
});

test('steps that never name an agent fall back to the empty state', async () => {
    await render({ nodes: [agent('step-1', { subtasks: [{ agent: null }] }), { id: 'x', type: 'note', data: {} }], events: messages('ghost', 3) });
    expect(node.textContent).toContain('Select or search a workflow to start executing');
    expect(cards()).toEqual([]);
});

test('the light theme uses the light channel colour and shows zero counts', async () => {
    await render({ nodes: [agent('step-1', { agent: 'solo' }), agent('step-2', { agent: 'helper' })] });
    expect(channels().map(line => line.getAttribute('stroke'))).toEqual(['#60a5fa']);
    expect(node.querySelector('.animate-pulse')).toBeNull();
    expect(text(cards()[1])).toContain('0 messages');
});
