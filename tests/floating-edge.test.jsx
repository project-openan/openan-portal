// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Position } from '@xyflow/react';
import { getEdgeParams } from '../packages/shared-workflow/src/CustomEdges/FloatingEdge/utils.js';

afterEach(cleanup);

// Minimal stand-ins for internal flow nodes: the geometry utils only read
// measured size and the absolute position. Hoisted so the @xyflow/react mock
// factory can share them.
const nodeById = vi.hoisted(() => {
    const node = (x, y, w = 100, h = 100) => ({
        measured: { width: w, height: h },
        internals: { positionAbsolute: { x, y } },
    });
    return { a: node(0, 0), b: node(300, 0), ghost: null, node };
});

describe('getEdgeParams picks the touching sides of two nodes', () => {
    test('a node to the right is exited on the right and entered on the left', () => {
        const source = nodeById.node(0, 0);
        const target = nodeById.node(300, 0);
        const params = getEdgeParams(source, target);
        expect(params.sx).toBe(100); // source right edge
        expect(params.sy).toBe(50); // vertical centre
        expect(params.tx).toBe(300); // target left edge
        expect(params.ty).toBe(50);
        expect(params.sourcePos).toBe(Position.Right);
        expect(params.targetPos).toBe(Position.Left);
    });

    test('a node below is exited on the bottom and entered on the top', () => {
        const params = getEdgeParams(nodeById.node(0, 0), nodeById.node(0, 300));
        expect(params.sy).toBe(100);
        expect(params.ty).toBe(300);
        expect(params.sourcePos).toBe(Position.Bottom);
        expect(params.targetPos).toBe(Position.Top);
    });

    test('a node above is exited on the top and entered on the bottom', () => {
        const params = getEdgeParams(nodeById.node(0, 300), nodeById.node(0, 0));
        expect(params.sy).toBe(300);
        expect(params.ty).toBe(100);
        expect(params.sourcePos).toBe(Position.Top);
        expect(params.targetPos).toBe(Position.Bottom);
    });

    test('a node to the left is exited on the left and entered on the right', () => {
        const params = getEdgeParams(nodeById.node(300, 0), nodeById.node(0, 0));
        expect(params.sx).toBe(300);
        expect(params.tx).toBe(100);
        expect(params.sourcePos).toBe(Position.Left);
        expect(params.targetPos).toBe(Position.Right);
    });

    test('overlapping nodes fall back to the top side', () => {
        const params = getEdgeParams(nodeById.node(0, 0), nodeById.node(0, 0));
        expect(params.sourcePos).toBe(Position.Top);
        expect(params.targetPos).toBe(Position.Top);
    });

    test('non-square nodes exit on the right face and enter on the left face', () => {
        const source = nodeById.node(0, 0, 200, 50);
        const target = nodeById.node(500, 0, 120, 80);
        const params = getEdgeParams(source, target);
        // both nodes sit side by side: the contact points are on the facing
        // edges, slightly off the vertical centres because the target centre
        // (y=40) sits below the source centre (y=25)
        expect(params.sx).toBe(200);
        expect(params.sy).toBeCloseTo(28.26, 1);
        expect(params.tx).toBe(500);
        expect(params.ty).toBeCloseTo(38.05, 1);
        expect(params.sourcePos).toBe(Position.Right);
        expect(params.targetPos).toBe(Position.Left);
    });
});

// The edge component reads internal node state through useInternalNode;
// substitute deterministic geometry instead of a full flow instance.
vi.mock('@xyflow/react', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useInternalNode: (id) => nodeById[id] ?? null };
});
const FloatingEdge = (await import('../packages/shared-workflow/src/CustomEdges/FloatingEdge/index.jsx')).default;

describe('FloatingEdge component', () => {

    const pathNumbers = container => {
        const path = container.querySelector('path.react-flow__edge-path');
        if (!path) return null;
        return path.getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
    };

    test('draws a straight path between the touching sides', () => {
        const { container } = render(
            <svg>
                <FloatingEdge id="e1" source="a" target="b" />
            </svg>,
        );
        // sx=100,sy=50 → tx=300,ty=50: a straight line between the touching sides
        expect(pathNumbers(container)).toEqual([100, 50, 300, 50]);
    });

    test('renders nothing while an endpoint node is unknown', () => {
        const { container } = render(
            <svg>
                <FloatingEdge id="e2" source="a" target="ghost" />
            </svg>,
        );
        expect(container.querySelector('path')).toBeNull();
    });
});
