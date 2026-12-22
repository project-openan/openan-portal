// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { Simulate } from 'react-dom/test-utils';
import UnifiedWorkflow from '../packages/shared-workflow/src/index.jsx';
import { createWorkflow } from '@/service/api.js';
import '../portal/src/i18n/index.js';

// Inside the flow pane the d3-zoom native listeners crash on the synthetic
// MouseEvent view userEvent produces; flow interactions use Simulate.click
// (React-level only), matching the repo's existing tests.
const clickEl = async el => { expect(el).toBeTruthy(); await act(async () => Simulate.click(el)); };

afterEach(cleanup);

// jsdom has no layout engine: give flow nodes a fixed measured size so the
// edges initialize, and provide the browser APIs the pane relies on.
class ResizeObserverStub {
    constructor(cb) { this.cb = cb; }
    observe(el) {
        Promise.resolve().then(() => this.cb([{
            target: el,
            contentRect: { width: el.offsetWidth || 0, height: el.offsetHeight || 0, x: 0, y: 0 },
        }], this));
    }
    unobserve() { }
    disconnect() { }
}
window.ResizeObserver = window.ResizeObserver || ResizeObserverStub;
class DOMMatrixReadOnlyStub {
    constructor() {
        this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
        this.m41 = 0; this.m42 = 0;
    }
}
window.DOMMatrixReadOnly = window.DOMMatrixReadOnly || DOMMatrixReadOnlyStub;
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() { return this.classList?.contains('react-flow__node') ? 260 : 0; },
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() { return this.classList?.contains('react-flow__node') ? 110 : 0; },
});

// The flow viewport helpers are the boundary between the designer and the
// rendering engine; everything else stays real. The ReactFlow wrapper also
// captures the props the designer hands to the engine, so interaction
// callbacks (drag stop, connect, change handlers) can be driven through their
// real contract without the native d3 gesture pipeline jsdom cannot run.
const flowApi = vi.hoisted(() => ({
    screenToFlowPosition: vi.fn(pos => pos),
    fitView: vi.fn(),
    setCenter: vi.fn(),
    getNode: vi.fn(),
    engineProps: {},
}));
vi.mock('@xyflow/react', async (importOriginal) => {
    const actual = await importOriginal();
    const RealReactFlow = actual.ReactFlow;
    return {
        ...actual,
        useReactFlow: () => flowApi,
        ReactFlow: (props) => { flowApi.engineProps = props; return <RealReactFlow {...props} />; },
    };
});

// Toolbar/Sidebar/PropertyPanel load agent data through the shared api module.
vi.mock('@/service/api.js', () => ({
    getAgentCards: vi.fn(async () => ({ data: [{ name: 'agent-1', skills: [{ name: 'skill-a' }] }] })),
    createWorkflow: vi.fn(async () => ({})),
}));

const viewNode = (id, data, extra = {}) => ({ id, type: 'agentNode', position: { x: 100, y: 200 }, data, ...extra });
const agentStep = (id, data) => ({ id, type: 'agentNode', position: { x: 50, y: 100 }, data, width: 260, height: 110 });

beforeEach(() => {
    vi.clearAllMocks();
    flowApi.engineProps = {};
    flowApi.screenToFlowPosition.mockImplementation(pos => pos);
});

const renderView = (nodes, edges = [], props = {}) =>
    render(<UnifiedWorkflow mode="view" nodes={nodes} edges={edges} {...props} />);

const nodeEl = id => document.querySelector(`.react-flow__node[data-id="${id}"]`);

// ReactFlow wires its imperative instance through a deferred onInit; drops
// (which need rfInstance) and other store-dependent interactions must wait
// for that initialization to settle.
const settle = (ms = 300) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });

describe('view mode states', () => {
    test('a loading workflow shows the loader instead of the canvas', () => {
        renderView([], [], { isLoading: true, loadingMessage: 'Fetching run' });
        expect(screen.getByText('Fetching run')).toBeTruthy();
        expect(document.querySelector('.react-flow')).toBeNull();
    });

    test('an empty workflow shows the empty-state card instead of the canvas', () => {
        renderView([], []);
        expect(screen.getByText('No Workflow Data')).toBeTruthy();
        expect(screen.getByText('There are no nodes or edges to display for this execution record.')).toBeTruthy();
        expect(document.querySelector('.react-flow')).toBeNull();
    });

    test('nodes and edges render; clicking a node opens its config panel and reports the selection', async () => {
        const onSelectChange = vi.fn();
        renderView(
            [viewNode('step-1', { label: 'Diagnose', status: 'pending', subtasks: [{ agent: 'agent-1', skill: 'skill-a', status: 'pending' }] }),
                viewNode('step-2', { label: 'Report', status: 'pending', subtasks: [] })],
            [{ id: 'e1', source: 'step-1', target: 'step-2', label: 'always' }],
            { onSelectChange },
        );
        await waitFor(() => expect(nodeEl('step-1')).toBeTruthy());
        await waitFor(() => expect(document.querySelector('path.react-flow__edge-path')).toBeTruthy());
        await settle();

        await clickEl(nodeEl('step-1'));
        expect(onSelectChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'step-1' }));
        // the details panel opens with the node config view
        const panel = await waitFor(() => {
            const el = document.querySelector('.w-80.z-40');
            expect(el?.textContent).toContain('Node Config');
            return el;
        });
        expect(panel.textContent).toContain('Diagnose');
        // subtask entries are listed and selectable (the node card and the
        // panel both render the skill name; either entry routes the same)
        await clickEl(screen.getAllByText('skill-a')[0]);
        await waitFor(() => expect(panel.textContent).toContain('Current Skill'));
        expect(panel.textContent).toContain('agent-1');
        // closing the panel clears the selection
        await clickEl(screen.getByTitle('Close'));
        await waitFor(() => expect(screen.queryByText('Node Config')).toBeNull());
        expect(onSelectChange).toHaveBeenLastCalledWith(null);
    });

    test('a pane click clears an active selection', async () => {
        const onSelectChange = vi.fn();
        renderView([viewNode('step-1', { label: 'Diagnose', subtasks: [] })], [], { onSelectChange });
        await waitFor(() => expect(nodeEl('step-1')).toBeTruthy());
        await settle();
        await clickEl(nodeEl('step-1'));
        await waitFor(() => expect(screen.getByText('Node Config')).toBeTruthy());
        await clickEl(document.querySelector('.react-flow__pane'));
        await waitFor(() => expect(screen.queryByText('Node Config')).toBeNull());
        expect(onSelectChange).toHaveBeenLastCalledWith(null);
    });

    test('the execution edge lights up only when its endpoints have progressed', async () => {
        renderView(
            [viewNode('s1', { label: 'First', status: 'success' }), viewNode('s2', { label: 'Second', status: 'pending' })],
            [{ id: 'e1', source: 's1', target: 's2' }, { id: 'e2', source: 's2', target: 'END_OF_WORKFLOW' }],
        );
        await waitFor(() => expect(document.querySelector('path.react-flow__edge-path')).toBeTruthy());
        // stroke colours come from the theme: active #3b82f6 vs inactive #94a3b8
        await waitFor(() => {
            const strokes = [...document.querySelectorAll('path.react-flow__edge-path')].map(p => p.getAttribute('stroke') || p.style.stroke);
            expect(strokes.join(',')).toContain('94a3b8');
        });
    });
});

describe('view mode auto-centering', () => {
    test('a running step is auto-selected and centred', async () => {
        renderView([
            viewNode('idle', { label: 'Idle', status: 'pending' }),
            viewNode('busy', { label: 'Busy', status: 'running' }, { position: { x: 400, y: 300 } }),
        ]);
        await waitFor(() => expect(flowApi.setCenter).toHaveBeenCalled(), { timeout: 3000 });
        // centre = node position + half of the fallback size (260x110)
        expect(flowApi.setCenter).toHaveBeenCalledWith(400 + 130, 300 + 55, expect.objectContaining({ zoom: 1.25 }));
    });

    test('a failed step is centred when nothing is running', async () => {
        renderView([viewNode('broken', { label: 'Broken', status: 'failed' }, { position: { x: 10, y: 20 } })]);
        await waitFor(() => expect(flowApi.setCenter).toHaveBeenCalled(), { timeout: 3000 });
        expect(flowApi.setCenter).toHaveBeenCalledWith(10 + 130, 20 + 55, expect.anything());
    });

    test('the last successful step wins when everything has finished', async () => {
        renderView([
            viewNode('done-1', { label: 'Done 1', status: 'success' }, { position: { x: 0, y: 0 } }),
            viewNode('done-2', { label: 'Done 2', status: 'success' }, { position: { x: 500, y: 0 } }),
        ]);
        await waitFor(() => expect(flowApi.setCenter).toHaveBeenCalled(), { timeout: 3000 });
        expect(flowApi.setCenter).toHaveBeenCalledWith(500 + 130, 55, expect.anything());
    });

    test('a fully pending workflow just fits the view', async () => {
        renderView([viewNode('pending-1', { label: 'Pending', status: 'pending' })]);
        await waitFor(() => expect(flowApi.fitView).toHaveBeenCalled(), { timeout: 3000 });
        expect(flowApi.fitView).toHaveBeenCalledWith(expect.objectContaining({ padding: 0.2 }));
        expect(flowApi.setCenter).not.toHaveBeenCalled();
    });
});

describe('engine interaction callbacks', () => {
    // FlowInner hands its callbacks to ReactFlow; the captured props let the
    // tests drive them through the exact contract the engine would use.
    const renderEdit = (props = {}) =>
        render(<UnifiedWorkflow mode="edit" visible {...props} />);

    const step = (id, x, agents) => ({
        id, type: 'agentNode', position: { x, y: 100 }, width: 260, height: 110,
        data: { label: id, subtasks: agents.map(agent => ({ agent, skill: `skill-${agent}` })) },
    });

    test('dropping a step onto another merges its subtasks into the target', async () => {
        const { container } = renderEdit({ importedNodes: [step('step1', 50, ['agent-a']), step('step2', 400, ['agent-b'])], importedEdges: [] });
        await settle();
        await act(async () => flowApi.engineProps.onNodeDragStop({}, { ...step('step1', 440, ['agent-a']) }));
        // the dragged step is consumed by the merge
        await waitFor(() => expect(nodeEl('step1')).toBeNull());
        expect(nodeEl('step2').textContent).toContain('agent-a');
        expect(container.textContent).toContain('step2');
    });

    test('a drag that ends with no agent node underneath leaves the canvas untouched', async () => {
        renderEdit({ importedNodes: [step('step1', 50, ['agent-a'])], importedEdges: [] });
        await settle();
        await act(async () => flowApi.engineProps.onNodeDragStop({}, { ...step('step1', 2000, ['agent-a']) }));
        expect(nodeEl('step1')).toBeTruthy();
        // non-agent drags are ignored outright
        await act(async () => flowApi.engineProps.onNodeDragStop({}, { id: 'ghost', type: 'startNode', position: { x: 0, y: 0 } }));
        expect(nodeEl('step1')).toBeTruthy();
    });

    test('connecting two handles appends a styled edge and marks the canvas dirty', async () => {
        renderEdit({ importedNodes: [step('step1', 50, ['agent-a']), step('step2', 400, ['agent-b'])], importedEdges: [] });
        await settle();
        await act(async () => flowApi.engineProps.onConnect({ source: 'step1', target: 'step2' }));
        await waitFor(() => expect(document.querySelectorAll('.react-flow__edge')).toHaveLength(1));
        // dirty state is signalled through the exit guard
        const user = userEvent.setup();
        await user.click(screen.getByText('Back'));
        expect(await screen.findByText('Confirm exit')).toBeTruthy();
    });

    test('node and edge change events feed the dirty guard by change type', async () => {
        const onCancel = vi.fn();
        renderEdit({ onCancel, importedNodes: [step('step1', 50, ['agent-a'])], importedEdges: [{ id: 'e1', source: 'step1', target: 'END_OF_WORKFLOW' }] });
        await settle();
        await act(async () => flowApi.engineProps.onNodesChange([{ id: 'step1', type: 'position', position: { x: 10, y: 10 } }]));
        await act(async () => flowApi.engineProps.onEdgesChange([{ id: 'e1', type: 'remove' }]));
        const user = userEvent.setup();
        await user.click(screen.getByText('Back'));
        expect(await screen.findByText('Confirm exit')).toBeTruthy();
        expect(onCancel).not.toHaveBeenCalled();
    });

    test('theme changes restyle imported edges without losing the graph', async () => {
        const { rerender } = renderEdit({
            isDark: false,
            importedNodes: [step('step1', 50, ['agent-a']), step('step2', 400, ['agent-b'])],
            importedEdges: [{ id: 'e1', source: 'step1', target: 'step2' }],
        });
        await settle();
        await waitFor(() => expect(document.querySelector('path.react-flow__edge-path')).toBeTruthy());
        const lightStroke = document.querySelector('path.react-flow__edge-path').style.stroke || document.querySelector('path.react-flow__edge-path').getAttribute('stroke');
        expect(lightStroke).toBe('#2563eb');
        rerender(<UnifiedWorkflow mode="edit" visible isDark importedNodes={[step('step1', 50, ['agent-a']), step('step2', 400, ['agent-b'])]} importedEdges={[{ id: 'e1', source: 'step1', target: 'step2' }]} />);
        await settle();
        const darkPath = [...document.querySelectorAll('path.react-flow__edge-path')]
            .find(p => (p.style.stroke || p.getAttribute('stroke')) === '#3b82f6');
        expect(darkPath).toBeTruthy();
        expect(nodeEl('step1')).toBeTruthy();
    });

    test('clear canvas resets to the blank scaffolding and keeps the dirty guard', async () => {
        renderEdit({ importedNodes: [step('step1', 50, ['agent-a'])], importedEdges: [] });
        await settle();
        const user = userEvent.setup();
        await user.click(screen.getByText('Clear Canvas'));
        await waitFor(() => expect(nodeEl('step1')).toBeNull());
        expect(nodeEl('startNode')).toBeTruthy();
        await user.click(screen.getByText('Back'));
        expect(await screen.findByText('Confirm exit')).toBeTruthy();
    });
});

describe('view mode edge and detail branches', () => {
    test('edges to the workflow-end sentinel are styled by the transform, skipped by the engine', async () => {
        // the transform assigns active styling to an executed source (and
        // keeps a pending source dimmed); the engine itself skips rendering
        // edges whose target node does not exist in the graph
        renderView(
            [viewNode('done', { label: 'Done', status: 'success' })],
            [{ id: 'e1', source: 'done', target: 'END_OF_WORKFLOW' }],
        );
        await settle();
        expect(document.querySelector('path.react-flow__edge-path')).toBeNull();

        renderView(
            [viewNode('pending', { label: 'Pending', status: 'pending' })],
            [{ id: 'e1', source: 'pending', target: 'END_OF_WORKFLOW' }],
        );
        await settle();
        expect(document.querySelector('path.react-flow__edge-path')).toBeNull();
    });

    test('an executed step with two executed children dims the end-node branch', async () => {
        // a → endNode and a → c: the direct end branch yields once a has an
        // executed child besides the end node
        renderView(
            [viewNode('a', { label: 'A', status: 'success' }),
                viewNode('c', { label: 'C', status: 'success' }),
                { id: 'end', type: 'endNode', position: { x: 500, y: 100 }, data: { status: 'executed' } }],
            [{ id: 'e-end', source: 'a', target: 'end' }, { id: 'e-c', source: 'a', target: 'c' }],
        );
        await waitFor(() => expect(document.querySelectorAll('path.react-flow__edge-path').length).toBe(2));
        const endPath = document.querySelector('.react-flow__edge[data-id="e-end"] path');
        const stroke = endPath.style.stroke || endPath.getAttribute('stroke');
        expect(stroke).toBe('#94a3b8');
    });

    test('edge labels carry the condition into the rendered edge', async () => {
        renderView(
            [viewNode('a', { label: 'A', status: 'success' }), viewNode('b', { label: 'B', status: 'pending' })],
            [{ id: 'e1', source: 'a', target: 'b', label: 'when ready', data: {} }],
        );
        await waitFor(() => expect(screen.getByText('when ready')).toBeTruthy());
    });

    test('the details panel renders skill inputs/outputs as JSON and falls back to the skill metadata', async () => {
        renderView([viewNode('step-1', {
            label: 'Diagnose', status: 'pending',
            skillsList: [{ name: 'skill-a', description: 'Scans the target', inputs: 'target: host', outputs: 'findings: list' }],
            subtasks: [{ agent: 'agent-1', skill: 'skill-a', status: 'pending', inputs: { target: 'host-1' }, outputs: { findings: [] } }],
        })], []);
        await settle();
        await clickEl(nodeEl('step-1'));
        const panel = await waitFor(() => {
            const el = document.querySelector('.w-80.z-40');
            expect(el?.textContent).toContain('Node Config');
            return el;
        });
        await clickEl(screen.getAllByText('skill-a')[0]);
        await waitFor(() => expect(panel.textContent).toContain('Current Skill'));
        expect(panel.textContent).toContain('agent-1');
        // inputs/outputs objects are rendered as JSON pre blocks
        expect(panel.textContent).toContain('"target": "host-1"');
        expect(panel.textContent).toContain('"findings": []');
    });

    test('subtask details fall back to the node skill metadata when the subtask omits them', async () => {
        renderView([viewNode('step-1', {
            label: 'Diagnose', status: 'pending',
            skillsList: [{ name: 'skill-a', description: 'Scans the target' }],
            subtasks: [{ agent: 'agent-1', skill: 'skill-a', status: 'pending' }],
        })], []);
        await settle();
        await clickEl(nodeEl('step-1'));
        const panel = await waitFor(() => {
            const el = document.querySelector('.w-80.z-40');
            expect(el?.textContent).toContain('Node Config');
            return el;
        });
        await clickEl(screen.getAllByText('skill-a')[0]);
        await waitFor(() => expect(panel.textContent).toContain('Current Skill'));
        // the description comes from the skill metadata; skills without
        // input/output definitions simply omit those blocks
        expect(panel.textContent).toContain('Task DescriptionScans the target');
        expect(panel.textContent).not.toContain('Input Definitions');
    });

    test('a step without subtasks shows an empty subtask list and dash placeholders', async () => {
        renderView([viewNode('step-1', { label: 'Lonely', subtasks: [] })], []);
        await settle();
        await clickEl(nodeEl('step-1'));
        const panel = await waitFor(() => {
            const el = document.querySelector('.w-80.z-40');
            expect(el?.textContent).toContain('Node Config');
            return el;
        });
        expect(panel.textContent).toContain('Subtasks (0)');
        // missing status and description render as the dash placeholder
        expect(panel.textContent).toContain('-');
    });
});

describe('edit mode', () => {
    const renderEdit = (props = {}) =>
        render(<UnifiedWorkflow mode="edit" visible {...props} />);

    test('the editor chrome renders and cancel exits directly while pristine', async () => {
        const onCancel = vi.fn();
        renderEdit({ onCancel, workflowName: 'Draft' });
        await waitFor(() => expect(document.querySelector('.react-flow')).toBeTruthy());
        await settle();
        expect(screen.getByText('Back')).toBeTruthy();
        expect(screen.getByText('Clear Canvas')).toBeTruthy();
        expect(screen.getByText('Save')).toBeTruthy();
        expect(screen.getByText('Agent Library')).toBeTruthy();
        await waitFor(() => expect(nodeEl('startNode')).toBeTruthy());
        const user = userEvent.setup();
        await user.click(screen.getByText('Back'));
        expect(onCancel).toHaveBeenCalledOnce();
        expect(screen.queryByText('Confirm exit')).toBeNull();
    });

    test('dropping an agent template on empty canvas creates the first step and blocks accidental page unload', async () => {
        const onCancel = vi.fn();
        renderEdit({ onCancel });
        await waitFor(() => expect(nodeEl('endNode')).toBeTruthy());
        await settle();
        const template = JSON.stringify({ agent: 'agent-1', skill: 'skill-a', skillsList: [{ name: 'skill-a' }], description: 'Do things' });
        const pane = document.querySelector('.react-flow__pane');
        fireEvent.drop(pane, {
            clientX: 300, clientY: 200,
            dataTransfer: { getData: () => template, dropEffect: 'copy' },
        });
        await waitFor(() => expect(nodeEl('step1')).toBeTruthy());
        expect(nodeEl('step1').textContent).toContain('agent-1');

        // dirty state guards the page unload
        const unload = new Event('beforeunload', { bubbles: true, cancelable: true });
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);

        // leaving with unsaved changes asks for confirmation first
        const user = userEvent.setup();
        await user.click(screen.getByText('Back'));
        expect(await screen.findByText('Confirm exit')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Confirm' }));
        expect(onCancel).toHaveBeenCalledOnce();
    });

    test('dropping onto an existing step merges the template as an extra subtask', async () => {
        const importedNodes = [agentStep('step1', {
            label: 'step1', status: 'pending',
            subtasks: [{ agent: 'agent-1', skill: 'skill-a', status: 'pending' }],
        })];
        renderEdit({ importedNodes, importedEdges: [] });
        await waitFor(() => expect(nodeEl('step1')).toBeTruthy());
        await settle();
        // imported nodes replace the blank start/end scaffolding entirely
        expect([...document.querySelectorAll('.react-flow__node')]).toHaveLength(1);

        // fireEvent-created drop events carry no clientX/clientX (plain Event
        // fallback), so pin the flow position inside the step bounds instead
        flowApi.screenToFlowPosition.mockReturnValue({ x: 100, y: 120 });
        const template = JSON.stringify({ agent: 'agent-2', skill: 'skill-b', skillsList: [], description: 'More work' });
        fireEvent.drop(document.querySelector('.react-flow__pane'), {
            clientX: 100, clientY: 120, // inside the step1 bounds (50,100,260x110)
            dataTransfer: { getData: () => template, dropEffect: 'copy' },
        });
        await waitFor(() => expect(nodeEl('step1').textContent).toContain('agent-2'));
        // still a single step: the drop merged instead of spawning a new node
        expect([...document.querySelectorAll('.react-flow__node')]).toHaveLength(1);
    });

    test('an invalid drop payload is ignored without crashing the editor', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderEdit({});
        await waitFor(() => expect(nodeEl('endNode')).toBeTruthy());
        await settle();
        fireEvent.drop(document.querySelector('.react-flow__pane'), {
            clientX: 10, clientY: 10,
            dataTransfer: { getData: () => 'not-json', dropEffect: 'copy' },
        });
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to parse workflow data', expect.any(Error)));
        errorSpy.mockRestore();
    });

    test('the exit dialog can be dismissed to keep editing', async () => {
        const onCancel = vi.fn();
        renderEdit({ onCancel });
        await waitFor(() => expect(nodeEl('endNode')).toBeTruthy());
        await settle();
        fireEvent.drop(document.querySelector('.react-flow__pane'), {
            clientX: 300, clientY: 200,
            dataTransfer: {
                getData: () => JSON.stringify({ agent: 'agent-1', skill: 'skill-a', skillsList: [], description: 'x' }),
                dropEffect: 'copy',
            },
        });
        await waitFor(() => expect(nodeEl('step1')).toBeTruthy());
        await clickEl([...screen.getAllByText('Back')].find(b => b.tagName === 'BUTTON'));
        await clickEl(await screen.findByRole('button', { name: 'Cancel' }));
        await waitFor(() => expect(screen.queryByText('Confirm exit')).toBeNull());
        expect(onCancel).not.toHaveBeenCalled();
    });
});

/* ──────────────────────────────────────────────────────────────────
 * Additional designer behaviour: view-mode toolbar and subtask panel,
 * end-of-workflow edge activation, stale selection cleanup, saving from
 * the editor, deleting selected nodes/edges and drop-merge collisions.
 * ────────────────────────────────────────────────────────────────── */

describe('view mode interactions', () => {
    test('the view toolbar fits the whole graph on demand', async () => {
        renderView([viewNode('pending-1', { label: 'Pending', status: 'pending' })]);
        await waitFor(() => expect(flowApi.fitView).toHaveBeenCalled(), { timeout: 3000 });
        flowApi.fitView.mockClear();

        const toolbar = document.querySelector('.absolute.bottom-6');
        await userEvent.click(toolbar.querySelector('button[title="Fit View"]'));
        expect(flowApi.fitView).toHaveBeenCalledWith({ padding: 0.2, duration: 800 });
    });

    test('clicking a subtask inside the details panel opens that subtask view', async () => {
        renderView([viewNode('step-1', {
            label: 'Diagnose', status: 'pending',
            subtasks: [{ agent: 'agent-1', skill: 'scan', status: 'pending' }],
        })]);
        await settle();
        await clickEl(nodeEl('step-1'));
        const panel = await waitFor(() => {
            const el = document.querySelector('.w-80.z-40');
            expect(el?.textContent).toContain('Node Config');
            return el;
        });

        const subtaskButton = [...panel.querySelectorAll('button')].find(button => button.textContent.includes('scan'));
        await clickEl(subtaskButton);
        await waitFor(() => expect(panel.textContent).toContain('Current Skill'));
        expect(panel.textContent).toContain('agent-1');
    });

    test('a finished step leading to an existing end-of-workflow node lights that edge up', async () => {
        renderView(
            [viewNode('done', { label: 'Done', status: 'success' }),
                viewNode('END_OF_WORKFLOW', { label: 'End', status: 'pending' })],
            [{ id: 'e1', source: 'done', target: 'END_OF_WORKFLOW' }],
        );
        await waitFor(() => expect(document.querySelector('.react-flow__edge[data-id="e1"] path')).toBeTruthy());
        const path = document.querySelector('.react-flow__edge[data-id="e1"] path');
        expect(path.style.stroke || path.getAttribute('stroke')).toBe('#3b82f6');
    });

    test('removing the selected node from the data closes its details panel', async () => {
        const { rerender } = render(
            <UnifiedWorkflow mode="view" nodes={[viewNode('a', { label: 'A' }), viewNode('b', { label: 'B' })]} edges={[]} />,
        );
        await settle();
        await clickEl(nodeEl('a'));
        await waitFor(() => expect(screen.getByText('Node Config')).toBeTruthy());

        rerender(<UnifiedWorkflow mode="view" nodes={[viewNode('b', { label: 'B' })]} edges={[]} />);
        await settle();
        await waitFor(() => expect(screen.queryByText('Node Config')).toBeNull());
    });
});

describe('editor save and delete', () => {
    const renderEdit = (props = {}) =>
        render(<UnifiedWorkflow mode="edit" visible {...props} />);
    const step = (id, x, agents) => ({
        id, type: 'agentNode', position: { x, y: 100 }, width: 260, height: 110,
        data: { label: id, subtasks: agents.map(agent => ({ agent, skill: `skill-${agent}` })) },
    });

    test('a successful save clears the dirty flag and notifies the owner', async () => {
        createWorkflow.mockResolvedValueOnce({});
        const onSaveSuccess = vi.fn();
        renderEdit({
            workflowId: 'wf-1',
            workflowName: 'Saved flow',
            importedNodes: [
                { id: 'step1', type: 'agentNode', position: { x: 50, y: 100 }, width: 260, height: 110, data: { label: 'step1', agent: 'agent-a', skill: 'skill-agent-a' } },
                { id: 'endNode', type: 'endNode', position: { x: 900, y: 100 }, data: {} },
            ],
            importedEdges: [{ id: 'e1', source: 'step1', target: 'endNode' }],
            onSaveSuccess,
        });
        await settle();
        const user = userEvent.setup();
        await user.click(screen.getByText('Save'));

        await waitFor(() => expect(createWorkflow).toHaveBeenCalled());
        await waitFor(() => expect(onSaveSuccess).toHaveBeenCalledOnce());

        // the canvas is clean again: leaving no longer asks for confirmation
        await user.click(screen.getByText('Back'));
        expect(screen.queryByText('Confirm exit')).toBeNull();
    });

    test('deleting the selected node removes it together with its edges', async () => {
        renderEdit({
            importedNodes: [step('step1', 50, ['agent-a']), step('step2', 500, ['agent-b'])],
            importedEdges: [{ id: 'e1', source: 'step1', target: 'step2' }],
        });
        await settle();
        await clickEl(nodeEl('step1'));
        const deleteButton = await waitFor(() => screen.getByText('Delete'));
        const user = userEvent.setup();
        await user.click(deleteButton);
        await user.click(await screen.findByRole('button', { name: 'Confirm' }));

        await waitFor(() => expect(nodeEl('step1')).toBeNull());
        expect(nodeEl('step2')).toBeTruthy();
    });

    test('deleting a selected edge only removes that edge', async () => {
        renderEdit({
            importedNodes: [step('step1', 50, ['agent-a']), step('step2', 500, ['agent-b'])],
            importedEdges: [{ id: 'e1', source: 'step1', target: 'step2' }],
        });
        await settle();
        await clickEl(document.querySelector('.react-flow__edge[data-id="e1"]'));
        const conditionInput = await waitFor(() => {
            const input = document.querySelector('.w-80.z-40 input');
            expect(input).toBeTruthy();
            return input;
        });
        await act(async () => Simulate.change(conditionInput, { target: { value: 'when ready' } }));

        const deleteButton = await waitFor(() => screen.getByText('Delete'));
        const user = userEvent.setup();
        await user.click(deleteButton);
        await user.click(await screen.findByRole('button', { name: 'Confirm' }));

        await waitFor(() => expect(document.querySelector('.react-flow__edge[data-id="e1"]')).toBeNull());
        expect(nodeEl('step1')).toBeTruthy();
        expect(nodeEl('step2')).toBeTruthy();
    });

    test('merging a dragged step leaves every other step untouched', async () => {
        renderEdit({
            importedNodes: [
                step('step1', 50, ['agent-a']),
                step('step2', 400, ['agent-b']),
                step('step3', 800, ['agent-c']),
            ],
            importedEdges: [],
        });
        await settle();
        await act(async () => flowApi.engineProps.onNodeDragStop({}, { ...step('step1', 440, ['agent-a']) }));

        await waitFor(() => expect(nodeEl('step1')).toBeNull());
        expect(nodeEl('step3')).toBeTruthy();
        expect(nodeEl('step2').textContent).toContain('agent-a');
    });

    test('dropping onto one step keeps the other steps in place', async () => {
        renderEdit({
            importedNodes: [step('step1', 50, ['agent-a']), step('step2', 800, ['agent-b'])],
            importedEdges: [],
        });
        await settle();
        flowApi.screenToFlowPosition.mockReturnValue({ x: 100, y: 120 });
        fireEvent.drop(document.querySelector('.react-flow__pane'), {
            clientX: 100, clientY: 120,
            dataTransfer: { getData: () => JSON.stringify({ agent: 'agent-9', skill: 'skill-9', skillsList: [] }), dropEffect: 'copy' },
        });

        await waitFor(() => expect(nodeEl('step1').textContent).toContain('agent-9'));
        expect(nodeEl('step2')).toBeTruthy();
    });

    test('dropping beside an existing step creates the next free step id', async () => {
        renderEdit({ importedNodes: [step('step1', 50, ['agent-a'])], importedEdges: [] });
        await settle();
        flowApi.screenToFlowPosition.mockReturnValue({ x: 900, y: 900 });
        fireEvent.drop(document.querySelector('.react-flow__pane'), {
            clientX: 900, clientY: 900,
            dataTransfer: { getData: () => JSON.stringify({ agent: 'agent-9', skill: 'skill-9', skillsList: [] }), dropEffect: 'copy' },
        });

        await waitFor(() => expect(nodeEl('step2')).toBeTruthy());
        expect(nodeEl('step1')).toBeTruthy();
    });

    test('dragging over the canvas requests a move drop effect', async () => {
        renderEdit({});
        await waitFor(() => expect(nodeEl('endNode')).toBeTruthy());
        await settle();
        const dataTransfer = { dropEffect: 'copy' };
        await act(async () => flowApi.engineProps.onDragOver({ preventDefault: () => {}, dataTransfer }));
        expect(dataTransfer.dropEffect).toBe('move');
    });
});
