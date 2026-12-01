// SPDX-License-Identifier: Apache-2.0
import { test, expect, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { act } from 'react';
import { Simulate } from 'react-dom/test-utils';
import UnifiedWorkflow from '../packages/shared-workflow/src/index.jsx';

vi.mock('@/service/api.js', () => ({
    getAgentCards: vi.fn(async () => ({ data: [] })),
    createWorkflow: vi.fn(async () => ({})),
}));

class ResizeObserverStub {
    constructor(cb) { this.cb = cb; }
    observe(el) { Promise.resolve().then(() => this.cb([{ target: el, contentRect: { width: el.offsetWidth || 0, height: el.offsetHeight || 0, x: 0, y: 0 } }], this)); }
    unobserve() { }
    disconnect() { }
}
window.ResizeObserver = window.ResizeObserver || ResizeObserverStub;
class DOMMatrixReadOnlyStub { constructor() { this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0; this.m41 = 0; this.m42 = 0; } }
window.DOMMatrixReadOnly = window.DOMMatrixReadOnly || DOMMatrixReadOnlyStub;
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { const cl = this.classList; if (cl?.contains('react-flow__node')) return 260; if (cl?.contains('react-flow')) return 800; return 0; } });
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { const cl = this.classList; if (cl?.contains('react-flow__node')) return 110; if (cl?.contains('react-flow')) return 600; return 0; } });

const flowApi = { screenToFlowPosition: vi.fn(pos => pos), fitView: vi.fn(), setCenter: vi.fn(), getNode: vi.fn() };
vi.mock('@xyflow/react', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useReactFlow: () => flowApi };
});

test('probe: native drag merge + click connect', async () => {
    const importedNodes = [
        { id: 'step1', type: 'agentNode', position: { x: 50, y: 100 }, width: 260, height: 110, data: { label: 'step1', subtasks: [{ agent: 'a', skill: 's' }] } },
        { id: 'step2', type: 'agentNode', position: { x: 400, y: 100 }, width: 260, height: 110, data: { label: 'step2', subtasks: [{ agent: 'b', skill: 's2' }] } },
    ];
    render(<UnifiedWorkflow mode="edit" importedNodes={importedNodes} importedEdges={[]} />);
    await waitFor(() => expect(document.querySelector('.react-flow__node[data-id="step1"]')).toBeTruthy());
    await new Promise(r => setTimeout(r, 300));

    // native drag: step1 centre ends inside step2's bounds → subtasks merge
    const step1 = document.querySelector('.react-flow__node[data-id="step1"]');
    fireEvent.mouseDown(step1.querySelector('h3'), { button: 0, clientX: 60, clientY: 110 });
    fireEvent.mouseMove(document.body, { clientX: 460, clientY: 130 });
    fireEvent.mouseUp(document.body, { clientX: 460, clientY: 130 });
    await new Promise(r => setTimeout(r, 100));
    console.log('nodes after drag:', [...document.querySelectorAll('.react-flow__node')].map(n => n.dataset.id));
    console.log('step2 text after drag:', document.querySelector('.react-flow__node[data-id="step2"]')?.textContent?.slice(0, 80));

    // click-connect: press the source handle, release on the target handle
    const sourceHandle = [...document.querySelectorAll('.react-flow__handle')].find(h => h.dataset.handleid === 's-right');
    const targetHandle = [...document.querySelectorAll('.react-flow__handle')].find(h => h.dataset.handleid === 't-left' && h.closest('[data-id="step2"]'));
    console.log('handles found:', !!sourceHandle, !!targetHandle);
    if (sourceHandle && targetHandle) {
        await act(async () => Simulate.mouseDown(sourceHandle, { button: 0 }));
        await new Promise(r => setTimeout(r, 30));
        await act(async () => Simulate.mouseUp(sourceHandle));
        await act(async () => Simulate.click(targetHandle));
        await new Promise(r => setTimeout(r, 100));
        console.log('edges after connect:', document.querySelectorAll('.react-flow__edge').length);
    }
    expect(true).toBe(true);
});
