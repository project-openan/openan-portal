// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import {
    BACKEND_STATUS,
    normalizeStatus,
    getLayoutedElements,
    getBestHandles,
    transformWorkflowToReactFlow,
    transformReactFlowToPSOP,
} from '../packages/shared-workflow/src/utils/index.jsx';

describe('normalizeStatus maps backend wording onto the standard states', () => {
    test.each([
        ['running'], ['RUNNING'], ['executing'], ['active'], ['processing'], ['started'],
        ['now running'], ['Keep-Running'],
    ])('%s is running', (status) => {
        expect(normalizeStatus(status)).toBe(BACKEND_STATUS.RUNNING);
    });

    test.each([
        ['success'], ['SUCCESS'], ['completed'], ['executed'], ['finished'], ['task success'],
    ])('%s is success', (status) => {
        expect(normalizeStatus(status)).toBe(BACKEND_STATUS.SUCCESS);
    });

    test.each([['failed'], ['FAILED'], ['error'], ['stopped'], ['fail-over']])('%s is failed', (status) => {
        expect(normalizeStatus(status)).toBe(BACKEND_STATUS.FAILED);
    });

    test.each([['pending'], ['queued'], ['unknown state'], [null], [undefined], [''], ['   ']])(
        '%s falls back to pending',
        (status) => {
            expect(normalizeStatus(status)).toBe(BACKEND_STATUS.PENDING);
        });
});

describe('getLayoutedElements positions nodes deterministically', () => {
    test('an empty graph yields empty output', () => {
        expect(getLayoutedElements([], [])).toEqual({ nodes: [], edges: [] });
    });

    test('a single node is centred by dagre and shifted down by the fixed first-node offset', () => {
        // dagre centres a lone 120x50 node at (60, 25); the layouter adds the
        // documented +40 first-node displacement and converts centre to corner.
        const { nodes } = getLayoutedElements(
            [{ id: 'single', width: 120, height: 50, position: { x: 0, y: 0 } }],
            [],
        );
        expect(nodes).toHaveLength(1);
        expect(nodes[0].position).toEqual({ x: 0, y: 40 });
    });

    test('a chained pair keeps the dagre x order and stacks the second node below the first', () => {
        const { nodes, edges } = getLayoutedElements(
            [
                { id: 'n1', width: 200, height: 160, position: { x: 0, y: 0 } },
                { id: 'n2', width: 200, height: 160, position: { x: 0, y: 0 } },
            ],
            [{ id: 'e1', source: 'n1', target: 'n2' }],
        );
        // dagre places the chain left-to-right (x: 100 then 480 for 200px nodes);
        // corner conversion subtracts half the width.
        expect(nodes[0].position.x).toBe(0);
        expect(nodes[1].position.x).toBe(380);
        // The second node is displaced from the first by a deterministic
        // 120-180px vertical offset, clamped so it never drifts beyond 400px
        // from its dagre row (y: 80 → corner 40±400 window).
        expect(Math.abs(nodes[1].position.y - nodes[0].position.y)).toBeGreaterThanOrEqual(120);
        expect(Math.abs(nodes[1].position.y - nodes[0].position.y)).toBeLessThanOrEqual(400);
        expect(Math.abs(nodes[1].position.y - (80 - 160 / 2))).toBeLessThanOrEqual(400);
        expect(edges).toEqual([{ id: 'e1', source: 'n1', target: 'n2' }]);
    });

    test('repeated calls return identical positions (no hidden randomness)', () => {
        const input = [
            { id: 'a', width: 200, height: 100, position: { x: 0, y: 0 } },
            { id: 'b', width: 200, height: 100, position: { x: 0, y: 0 } },
            { id: 'c', width: 200, height: 100, position: { x: 0, y: 0 } },
        ];
        const first = getLayoutedElements(input, []);
        const second = getLayoutedElements(input, []);
        expect(first).toEqual(second);
    });

    test('a long same-rank chain is pulled back once it drifts past the 400px guard', () => {
        // 'step' ids with this shape accumulate a positive deterministic
        // displacement per rank; without the 400px guard the chain would
        // drift monotonically far beyond its dagre row.
        const nodes = Array.from({ length: 8 }, (_, i) => ({
            id: `step${i + 1}`, width: 200, height: 100, position: { x: 0, y: 0 },
        }));
        const edges = nodes.slice(0, -1).map((n, i) => ({ id: `e${i}`, source: n.id, target: nodes[i + 1].id }));
        const { nodes: laidOut } = getLayoutedElements(nodes, edges);
        const finalYs = laidOut.map(n => n.position.y + n.height / 2);
        // some node must be pulled back towards its row (non-monotonic)
        const nonMonotonic = finalYs.some((y, i) => i > 0 && y < finalYs[i - 1]);
        expect(nonMonotonic).toBe(true);
        // the guard keeps every node within a bounded window
        expect(Math.max(...finalYs) - Math.min(...finalYs)).toBeLessThan(500);
    });
});

test('getBestHandles always exits right and enters left', () => {
    const source = { position: { x: 0, y: 0 }, width: 200, height: 100 };
    const target = { position: { x: 500, y: 300 }, width: 200, height: 100 };
    expect(getBestHandles(source, target)).toEqual({ sourceHandle: 's-right', targetHandle: 't-left' });
});

describe('transformWorkflowToReactFlow converts PSOP JSON into flow elements', () => {
    test('rejects payloads without steps', () => {
        expect(transformWorkflowToReactFlow(null)).toEqual({ nodes: [], edges: [] });
        expect(transformWorkflowToReactFlow({})).toEqual({ nodes: [], edges: [] });
        expect(transformWorkflowToReactFlow({ data: {} })).toEqual({ nodes: [], edges: [] });
    });

    test('unwraps the {data:{steps}} API envelope and synthesizes a start node for the first step', () => {
        const { nodes, edges } = transformWorkflowToReactFlow({
            data: { steps: [{ name: 'step1', agent: 'worker', skill: 'ping' }] },
        });
        const ids = nodes.map(n => n.id);
        expect(ids[0]).toBe('START_NODE');
        expect(ids).toContain('step1');
        expect(ids.at(-1)).toBe('END_OF_WORKFLOW');
        // start → first step and implicit step → end edges are generated
        expect(edges.some(e => e.source === 'START_NODE' && e.target === 'step1')).toBe(true);
        expect(edges.some(e => e.source === 'step1' && e.target === 'END_OF_WORKFLOW')).toBe(true);
        const agentNode = nodes.find(n => n.id === 'step1');
        expect(agentNode.type).toBe('agentNode');
        expect(agentNode.data.status).toBe(BACKEND_STATUS.PENDING);
        expect(agentNode.data.subtasks).toHaveLength(1);
        expect(agentNode.data.subtasks[0].agent).toBe('worker');
    });

    test('accepts a bare steps array and derives missing next links from the sequence', () => {
        const { nodes, edges } = transformWorkflowToReactFlow([
            { name: 'first', agent: 'a1', skill: 's1' },
            { name: 'second', agent: 'a2', skill: 's2' },
        ]);
        expect(nodes.map(n => n.id)).toEqual(['START_NODE', 'first', 'second', 'END_OF_WORKFLOW']);
        expect(edges.some(e => e.source === 'first' && e.target === 'second')).toBe(true);
    });

    test('explicit next links win over sequence order and end links map to END_OF_WORKFLOW', () => {
        const { edges } = transformWorkflowToReactFlow({
            steps: [{ name: 'root', next: [{ step: 'END', condition: 'always' }] }],
        });
        const endEdge = edges.find(e => e.target === 'END_OF_WORKFLOW');
        expect(endEdge).toBeTruthy();
        expect(endEdge.label).toBe('always');
        expect(endEdge.data.condition).toBe('always');
    });

    test('a running subtask marks the whole node running and animates its edges', () => {
        const { nodes, edges } = transformWorkflowToReactFlow({
            steps: [
                { name: 'busy', subtasks: [{ agent: 'a', skill: 's', status: 'RUNNING' }], next: [{ step: 'after' }] },
                { name: 'after' },
            ],
        });
        expect(nodes.find(n => n.id === 'busy').data.status).toBe(BACKEND_STATUS.RUNNING);
        expect(edges.find(e => e.source === 'busy' && e.target === 'after').animated).toBe(true);
    });

    test('a fully successful workflow marks the end node success', () => {
        const { nodes } = transformWorkflowToReactFlow({
            steps: [{ name: 'done', status: 'completed' }],
        });
        expect(nodes.find(n => n.id === 'END_OF_WORKFLOW').data.status).toBe(BACKEND_STATUS.SUCCESS);
    });

    test('does not mutate the input steps (normalized next is cleaned up)', () => {
        const raw = { steps: [{ name: 's1', next: [{ step: 's2' }] }, { name: 's2' }] };
        transformWorkflowToReactFlow(raw);
        expect(raw.steps[0]._normalizedNext).toBeUndefined();
        expect(Object.keys(raw.steps[0])).not.toContain('_normalizedNext');
    });

    test('an edge pointing at an unknown step is kept without handle decorations', () => {
        const { edges } = transformWorkflowToReactFlow({
            steps: [
                { name: 'a', next: [{ step: 'ghost', condition: 'lost' }] },
                { name: 'b' },
            ],
        });
        const dangling = edges.find(edge => edge.target === 'ghost');
        expect(dangling).toBeTruthy();
        expect(dangling.source).toBe('a');
        expect(dangling.sourceHandle).toBeUndefined();
        expect(dangling.targetHandle).toBeUndefined();
    });
});

describe('transformWorkflowToReactFlow keeps a pre-existing END_OF_WORKFLOW node', () => {
    test('a workflow that already names its END node updates that node instead of adding a duplicate', () => {
        const { nodes } = transformWorkflowToReactFlow({
            steps: [{
                name: 'END_OF_WORKFLOW',
                subtasks: [{ agent: 'ops', skill: 'report', status: 'success' }],
            }],
        });
        const endNodes = nodes.filter(node => node.id === 'END_OF_WORKFLOW');
        expect(endNodes).toHaveLength(1);
        expect(endNodes[0].data.status).toBe(BACKEND_STATUS.SUCCESS);
    });
});

describe('transformReactFlowToPSOP converts flow elements back into PSOP JSON', () => {
    const agentNode = (id, data) => ({ id, type: 'agentNode', data });

    test('keeps metadata and only serializes agent nodes', () => {
        const psop = transformReactFlowToPSOP(
            [
                { id: 'START_NODE', type: 'startNode', data: {} },
                agentNode('step1', { label: 'Step 1', agent: 'a', skill: 's', status: 'success' }),
                { id: 'END_OF_WORKFLOW', type: 'endNode', data: {} },
            ],
            [{ source: 'START_NODE', target: 'step1' }, { source: 'step1', target: 'END_OF_WORKFLOW' }],
            { id: 'wf-1', name: 'Demo', description: 'A demo workflow', tags: ['ops'] },
        );
        expect(psop).toMatchObject({ id: 'wf-1', name: 'Demo', description: 'A demo workflow', tags: ['ops'] });
        expect(psop.steps).toHaveLength(1);
        expect(psop.steps[0]).toMatchObject({ name: 'step1', type: 'AllSuccess' });
        // the edge from START is skipped, the edge to end becomes step: 'end'
        expect(psop.steps[0].next).toEqual([{ step: 'end', condition: '' }]);
    });

    test('subtasks keep their normalized status; steps without outgoing edges drop the next key', () => {
        const psop = transformReactFlowToPSOP(
            [agentNode('solo', { subtasks: [{ agent: 'a', skill: 's', status: 'Completed' }] })],
            [],
        );
        expect(psop.steps[0].subtasks[0].status).toBe(BACKEND_STATUS.SUCCESS);
        expect(psop.steps[0].next).toBeUndefined();
    });

    test('a node without subtasks synthesizes one from its own fields', () => {
        const psop = transformReactFlowToPSOP(
            [agentNode('step9', { description: 'do things', agent: 'ops-agent', skill: 'scan', status: 'running' })],
            [],
        );
        expect(psop.steps[0].subtasks).toEqual([{
            description: 'do things', agent: 'ops-agent', skill: 'scan', status: BACKEND_STATUS.RUNNING,
        }]);
    });

    test('layer above 1 is clamped to 1 and empty context_from becomes null', () => {
        const psop = transformReactFlowToPSOP(
            [agentNode('agg', { layer: 5, context_from: [] })],
            [],
        );
        expect(psop.steps[0].layer).toBe(1);
        expect(psop.steps[0].context_from).toBeNull();
    });

    test('edge conditions fall back to the edge data when no label is set', () => {
        const psop = transformReactFlowToPSOP(
            [agentNode('a', {}), agentNode('b', {})],
            [{ source: 'a', target: 'b', data: { condition: 'when ready' } }],
        );
        expect(psop.steps[0].next).toEqual([{ step: 'b', condition: 'when ready' }]);
    });
});
