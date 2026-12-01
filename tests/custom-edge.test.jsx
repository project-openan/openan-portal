// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlow } from '@xyflow/react';
import CustomEdge from '../packages/shared-workflow/src/CustomEdge/index.jsx';
import '../portal/src/i18n/index.js';

afterEach(cleanup);

// jsdom has no ResizeObserver and no layout engine: give the flow's node
// measurement pipeline a fixed size for node elements so edges initialize.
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
// d3-zoom / xyflow transform math touches DOMMatrixReadOnly, absent in jsdom.
class DOMMatrixReadOnlyStub {
    constructor() {
        this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
        this.m41 = 0; this.m42 = 0;
    }
}
window.DOMMatrixReadOnly = window.DOMMatrixReadOnly || DOMMatrixReadOnlyStub;
const withFakeLayout = () => {
    const define = (prop, width) => Object.defineProperty(HTMLElement.prototype, prop, {
        configurable: true,
        get() { return this.classList?.contains('react-flow__node') ? width : 0; },
    });
    const width = define('offsetWidth', 200);
    const height = define('offsetHeight', 60);
    return () => { delete HTMLElement.prototype.offsetWidth; delete HTMLElement.prototype.offsetHeight; void width; void height; };
};

const renderFlow = (edge) => {
    const restore = withFakeLayout();
    const result = render(
        <div style={{ width: 800, height: 600 }}>
            <ReactFlow
                nodes={[{ id: 'a', position: { x: 0, y: 0 }, data: {} },
                    { id: 'b', position: { x: 400, y: 0 }, data: {} }]}
                edges={[edge]}
                edgeTypes={{ custom: CustomEdge }}
                fitView={false}
                proOptions={{ hideAttribution: true }}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
            />
        </div>,
    );
    result.unmount = async () => { restore(); result.unmount(); };
    return result;
};

const renderAndWait = async (edge) => {
    const result = renderFlow(edge);
    await waitFor(() => expect(
        document.querySelectorAll('.react-flow__node')).toHaveLength(2));
    return result;
};

describe('CustomEdge inside a flow', () => {
    test('an edge without a condition renders only the base path', async () => {
        const { container } = await renderAndWait({ id: 'e', source: 'a', target: 'b', type: 'custom', data: {} });
        await waitFor(() => expect(container.querySelector('path.react-flow__edge-path')).toBeTruthy());
        const labelLayer = document.querySelector('.react-flow__edgelabel-renderer');
        expect(labelLayer?.childElementCount ?? 0).toBe(0);
    });

    test('a labelled edge renders the condition text in the edge label layer', async () => {
        await renderAndWait({ id: 'e', source: 'a', target: 'b', type: 'custom', label: 'when link is down', data: { condition: 'when link is down' } });
        await waitFor(() => expect(screen.getByText('when link is down')).toBeTruthy());
    });

    test('hovering a labelled edge opens a fixed-position tooltip and leaving closes it', async () => {
        const user = userEvent.setup();
        await renderAndWait({ id: 'e', source: 'a', target: 'b', type: 'custom', label: 'when link is down', data: {} });
        const label = await waitFor(() => screen.getByText('when link is down'));
        await user.hover(label);
        // the tooltip is portalled to document.body as a fixed-position box
        await waitFor(() => expect(
            [...document.body.children].some(el => el.style.position === 'fixed')).toBe(true));
        await user.unhover(label);
        await waitFor(() => expect(
            [...document.body.children].some(el => el.style.position === 'fixed')).toBe(false));
    });
});
