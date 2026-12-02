// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { expect, test, vi } from 'vitest';
const apiState = vi.hoisted(() => ({ agentCards: [], fail: false }));
vi.mock('../portal/src/service/api.js', () => ({
    getAgentCards: async () => {
        if (apiState.fail) throw new Error('backend down');
        return { data: apiState.agentCards };
    },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
import PropertyPanel from '../packages/shared-workflow/src/property_panel/index.jsx';

test('selection changes between empty, node, edge and removed node without hook-order crashes', async () => {
    const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
    const node = { id: 'a', type: 'agentNode', data: { label: 'Agent' } };
    const edge = { id: 'e', source: 'a', target: 'b', data: {} };
    const props = { nodes: [node], edges: [edge], setNodes: vi.fn(), setEdges: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() };
    try {
        for (const selectedElement of [null, node, edge, { id: 'missing' }, node, null]) {
            await act(async () => root.render(<PropertyPanel {...props} selectedElement={selectedElement} />));
            expect(container.textContent).not.toBe('');
        }
    } finally { await act(async () => root.unmount()); container.remove(); }
});

// ---- behaviour additions ----------------------------------------------------

const node = (id, data) => ({ id, type: 'agentNode', data });
const edge = (id, source, target, data = {}) => ({ id, source, target, data });

let container, root;
const mountPanel = async (selectedElement, nodes, edges, overrides = {}) => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    const props = {
        selectedElement, nodes, edges,
        setNodes: vi.fn(), setEdges: vi.fn(), onDelete: vi.fn(), onClose: vi.fn(), setPhenomenon: vi.fn(),
        ...overrides,
    };
    await act(async () => root.render(<PropertyPanel {...props} />));
    return props;
};
const unmount = async () => { await act(async () => root.unmount()); container.remove(); };
// fold every updater the panel emitted into a final state
const foldSetState = (initial, setStateMock) =>
    setStateMock.mock.calls.reduce((state, [updater]) => updater(state), initial);

test('a node with subtasks lists them and the remove button drops one with a height recalculation', async () => {
    const nodes = [node('a', { label: 'Step A', subtasks: [
        { agent: 'agent-1', skill: 'scan', status: 'success' },
        { agent: 'agent-2', skill: 'report', status: 'pending' },
    ] })];
    const props = await mountPanel(nodes[0], nodes, []);
    expect(container.textContent).toContain('workflow.panel.subtasks (2)');
    expect(container.textContent).toContain('agent-2');
    const removeButtons = [...container.querySelectorAll('button[title="workflow.panel.removeSubtask"]')];
    expect(removeButtons).toHaveLength(2);
    await act(async () => Simulate.click(removeButtons[1]));
    const next = foldSetState(nodes, props.setNodes);
    expect(next[0].data.subtasks).toEqual([{ agent: 'agent-1', skill: 'scan', status: 'success' }]);
    expect(next[0].height).toBe(80 + 1 * 55);
    await unmount();
});

test('editing a subtask description updates only that subtask', async () => {
    const nodes = [node('a', { label: 'Step A', subtasks: [
        { agent: 'agent-1', skill: 'scan', description: 'first' },
        { agent: 'agent-2', skill: 'report', description: 'second' },
    ] })];
    const props = await mountPanel(nodes[0], nodes, []);
    const descInputs = [...container.querySelectorAll('input')].filter(input => input.value === 'first' || input.value === 'second');
    expect(descInputs).toHaveLength(2);
    await act(async () => Simulate.change(descInputs[0], { target: { value: 'first, revised' } }));
    const next = foldSetState(nodes, props.setNodes);
    expect(next[0].data.subtasks[0].description).toBe('first, revised');
    expect(next[0].data.subtasks[1].description).toBe('second');
    await unmount();
});

test('switching a single subtask skill refreshes skill, inputs and outputs from the skill definitions', async () => {
    const skillsList = [
        { name: 'scan', inputs: 'target: host to scan', outputs: 'findings: raw findings' },
        { name: 'report', inputs: 'template: layout', outputs: 'document: rendered report' },
    ];
    const nodes = [node('a', { label: 'Step A', skillsList, subtasks: [{ agent: 'agent-1', skill: 'scan', skillsList }] })];
    const props = await mountPanel(nodes[0], nodes, []);
    const select = container.querySelector('select');
    expect(select.value).toBe('scan');
    await act(async () => Simulate.change(select, { target: { value: 'report' } }));
    const next = foldSetState(nodes, props.setNodes);
    expect(next[0].data.skill).toBe('report');
    expect(next[0].data.inputs).toEqual({ template: 'layout' });
    expect(next[0].data.outputs).toEqual({ document: 'rendered report' });
    expect(next[0].data.subtasks[0].skill).toBe('report');
    await unmount();
});

test('available skills come from the fetched agent cards, not only the node data', async () => {
    apiState.agentCards = [{ name: 'agent-1', skills: [{ name: 'skill-from-api' }] }];
    const nodes = [node('a', { label: 'Step A', subtasks: [{ agent: 'agent-1', skill: 'skill-from-api' }] })];
    const props = await mountPanel(nodes[0], nodes, []);
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    const select = container.querySelector('select');
    const options = [...select.querySelectorAll('option')].map(o => o.value);
    expect(options).toContain('skill-from-api');
    await unmount();
    apiState.agentCards = [];
});

test('step type and orchestration layer selects update the node data', async () => {
    const nodes = [node('a', { label: 'Step A', type: 'AllSuccess', layer: 0 })];
    const props = await mountPanel(nodes[0], nodes, []);
    const selects = [...container.querySelectorAll('select')];
    expect(selects[0].value).toBe('AllSuccess');
    await act(async () => Simulate.change(selects[0], { target: { value: 'AnySuccess' } }));
    expect(foldSetState(nodes, props.setNodes)[0].data.type).toBe('AnySuccess');
    await act(async () => Simulate.change(selects[1], { target: { value: '1' } }));
    expect(foldSetState(nodes, props.setNodes)[0].data.layer).toBe(1);
    await unmount();
});

test('an aggregation node with a manual selection lists predecessor chips; toggling one off clears the list', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('other', { label: 'Other' }),
        node('down', { label: 'Downstream', layer: 1, context_from: ['up'] }),
    ];
    const edges = [edge('e1', 'up', 'down'), edge('e2', 'other', 'down')];
    const props = await mountPanel(nodes[2], nodes, edges);
    expect(container.textContent).toContain('workflow.panel.contextFromHintManual');
    const chips = [...container.querySelectorAll('button')]
        .filter(b => ['Upstream', 'Other'].includes(b.textContent));
    expect(chips.map(b => b.textContent)).toEqual(['Upstream', 'Other']);
    // the already-selected chip is highlighted
    expect(chips[0].className).toContain('bg-blue');
    await act(async () => Simulate.click(chips[0]));
    // removing the last selection falls back to auto-derivation
    expect(foldSetState(nodes, props.setNodes)[2].data.context_from).toBeNull();
    await unmount();
});

test('clicking a not-yet-selected predecessor adds it to context_from', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('other', { label: 'Other' }),
        node('down', { label: 'Downstream', layer: 1, context_from: ['up'] }),
    ];
    const edges = [edge('e1', 'up', 'down'), edge('e2', 'other', 'down')];
    const props = await mountPanel(nodes[2], nodes, edges);
    const otherChip = [...container.querySelectorAll('button')].find(b => b.textContent === 'Other');
    await act(async () => Simulate.click(otherChip));
    expect(foldSetState(nodes, props.setNodes)[2].data.context_from).toEqual(['up', 'other']);
    await unmount();
});

test('the all-predecessors mode selects the star and the auto button clears it again', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('down', { label: 'Downstream', layer: 1, context_from: ['*'] }),
    ];
    const edges = [edge('e1', 'up', 'down')];
    const props = await mountPanel(nodes[1], nodes, edges);
    expect(container.textContent).toContain('workflow.panel.contextFromHintStar');
    const autoBtn = [...container.querySelectorAll('button')].find(b => b.textContent === 'workflow.panel.contextFromAuto');
    await act(async () => Simulate.click(autoBtn));
    expect(foldSetState(nodes, props.setNodes)[1].data.context_from).toBeNull();
    await unmount();
});

test('a selected edge shows endpoints and the condition edit syncs the visible label', async () => {
    const edges = [edge('e1', 'step-a', 'step-b', { condition: '' })];
    const props = await mountPanel(edges[0], [node('step-a', {}), node('step-b', {})], edges);
    expect(container.textContent).toContain('workflow.panel.edgeConfig');
    expect(container.textContent).toContain('step-a');
    expect(container.textContent).toContain('step-b');
    const conditionInput = container.querySelector('input');
    await act(async () => Simulate.change(conditionInput, { target: { value: 'when link is down' } }));
    const next = foldSetState(edges, props.setEdges);
    expect(next[0].data.condition).toBe('when link is down');
    expect(next[0].label).toBe('when link is down');
    await unmount();
});

test('skill definitions pre-fill empty inputs and outputs when the node has none', async () => {
    const nodes = [node('a', {
        label: 'Step A', skill: 'scan',
        skillsList: [{ name: 'scan', inputs: 'target: host', outputs: 'findings: list' }],
    })];
    const props = await mountPanel(nodes[0], nodes, []);
    const next = foldSetState(nodes, props.setNodes);
    expect(next[0].data.inputs).toEqual({ target: 'host' });
    expect(next[0].data.outputs).toEqual({ findings: 'list' });
    await unmount();
});

test('subtask status drives the dot colour through every state family', async () => {
    const nodes = [node('a', { label: 'Step A', subtasks: [
        { agent: 'agent-1', skill: 's', status: 'failed' },
        { agent: 'agent-2', skill: 's', status: 'running' },
        { agent: 'agent-3', skill: 's', status: 'completed' },
        { agent: 'agent-4', skill: 's' },
    ] })];
    const props = await mountPanel(nodes[0], nodes, []);
    const dots = [...container.querySelectorAll('.rounded-full')].filter(el => el.className.includes('bg-'));
    const classes = dots.map(el => el.className);
    expect(classes.join(' ')).toContain('bg-rose-500');
    expect(classes.join(' ')).toContain('bg-blue-500');
    expect(classes.join(' ')).toContain('bg-emerald-500');
    // unknown status falls back to the neutral zinc dot
    expect(classes.join(' ')).toContain('bg-zinc-400');
    await unmount();
});

test('with several subtasks a skill switch only rewrites the subtask list', async () => {
    const skillsList = [
        { name: 'scan', inputs: 'target: host', outputs: 'findings: list' },
        { name: 'report', inputs: 'template: layout', outputs: 'document: report' },
    ];
    const nodes = [node('a', { label: 'Step A', skillsList, subtasks: [
        { agent: 'agent-1', skill: 'scan', skillsList },
        { agent: 'agent-2', skill: 'report', skillsList },
    ] })];
    const props = await mountPanel(nodes[0], nodes, []);
    const select = container.querySelectorAll('select')[0];
    await act(async () => Simulate.change(select, { target: { value: 'report' } }));
    const next = foldSetState(nodes, props.setNodes);
    // subtask skill updated, but the node-level skill/inputs stay untouched
    expect(next[0].data.subtasks[0].skill).toBe('report');
    expect(next[0].data.skill).toBeUndefined();
    expect(next[0].data.inputs).toBeUndefined();
    await unmount();
});

test('a subtask whose skill is missing from every list still offers it as a select option', async () => {
    const nodes = [node('a', { label: 'Step A', subtasks: [{ agent: 'agent-9', skill: 'legacy-skill' }] })];
    const props = await mountPanel(nodes[0], nodes, []);
    const select = container.querySelector('select');
    const options = [...select.querySelectorAll('option')].map(o => o.value);
    expect(options).toEqual(['legacy-skill']);
    await unmount();
});
test('clicking a predecessor chip while in star mode converts to a manual selection', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('other', { label: 'Other' }),
        node('down', { label: 'Downstream', layer: 1, context_from: ['*'] }),
    ];
    const edges = [edge('e1', 'up', 'down'), edge('e2', 'other', 'down')];
    const props = await mountPanel(nodes[2], nodes, edges);
    expect(container.textContent).toContain('workflow.panel.contextFromHintStar');
    // every eligible predecessor chip is shown selected under the star
    const chips = [...container.querySelectorAll('button')].filter(b => ['Upstream', 'Other'].includes(b.textContent));
    expect(chips.every(c => c.className.includes('bg-blue'))).toBe(true);
    // toggling one converts the star into the manual predecessor list minus that step
    await act(async () => Simulate.click(chips[0]));
    expect(foldSetState(nodes, props.setNodes)[2].data.context_from).toEqual(['other']);
    await unmount();
});

test('an empty context_from on an aggregation node shows the auto badge and the full eligible list', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('down', { label: 'Downstream', layer: 1, context_from: [] }),
    ];
    const edges = [edge('e1', 'up', 'down')];
    await mountPanel(nodes[1], nodes, edges);
    // the auto-derive badge shows and every eligible step is offered
    expect(container.textContent).toContain('workflow.panel.contextFromAuto');
    const chips = [...container.querySelectorAll('button')].filter(b => b.textContent === 'Upstream');
    expect(chips).toHaveLength(1);
    await unmount();
});

test('an aggregation node with no eligible predecessors reports the empty hint', async () => {
    const nodes = [
        node('down', { label: 'Downstream', layer: 1, context_from: ['x'] }),
    ];
    await mountPanel(nodes[0], nodes, []);
    expect(container.textContent).toContain('workflow.panel.contextFromNone');
    await unmount();
});

test('a failed agent-card fetch keeps the panel usable', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    apiState.fail = true;
    const nodes = [node('a', { label: 'Step A' })];
    const props = await mountPanel(nodes[0], nodes, []);
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    expect(container.textContent).toContain('workflow.panel.nodeConfig');
    await unmount();
    errorSpy.mockRestore();
    apiState.fail = false;
});

test('editing one edge leaves every other edge untouched', async () => {
    const edges = [edge('e1', 'a', 'b', { condition: '' }), edge('e2', 'b', 'c', { condition: 'keep' })];
    const props = await mountPanel(edges[0], [node('a', {}), node('b', {}), node('c', {})], edges);
    await act(async () => Simulate.change(container.querySelector('input'), { target: { value: 'when x' } }));
    const next = foldSetState(edges, props.setEdges);
    expect(next[0]).toMatchObject({ id: 'e1', label: 'when x', data: { condition: 'when x' } });
    expect(next[1]).toBe(edges[1]);
    await unmount();
});

test('the all-predecessors shortcut selects the star mode', async () => {
    const nodes = [
        node('up', { label: 'Upstream' }),
        node('down', { label: 'Downstream', layer: 1, context_from: [] }),
    ];
    const props = await mountPanel(nodes[1], nodes, [edge('e1', 'up', 'down')]);
    const allButton = [...container.querySelectorAll('button')].find(b => b.textContent === 'workflow.panel.contextFromAll');
    await act(async () => Simulate.click(allButton));
    expect(foldSetState(nodes, props.setNodes)[1].data.context_from).toEqual(['*']);
    await unmount();
});

test('the confirm button closes the property panel', async () => {
    const nodes = [node('a', { label: 'Step A' })];
    const props = await mountPanel(nodes[0], nodes, []);
    const confirmButton = [...container.querySelectorAll('button')].find(b => b.textContent === 'workflow.panel.confirm');
    await act(async () => Simulate.click(confirmButton));
    expect(props.onClose).toHaveBeenCalledOnce();
    await unmount();
});
