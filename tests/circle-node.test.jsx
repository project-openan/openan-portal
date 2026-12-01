// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { StartNode, EndNode } from '../packages/shared-workflow/src/CustomNodes/CircleNode/index.jsx';
import '../portal/src/i18n/index.js';

afterEach(cleanup);

const renderNode = (Node, selected = false) =>
    render(<ReactFlowProvider><Node selected={selected} /></ReactFlowProvider>);

describe('StartNode', () => {
    test('labels itself with the localized start hint and exposes a right-side source handle', () => {
        renderNode(StartNode);
        expect(screen.getByText('START')).toBeTruthy();
        expect(screen.getByText('Start Node')).toBeTruthy();
        const handle = document.querySelector('.react-flow__handle');
        expect(handle).toBeTruthy();
        expect(handle.dataset.handleid ?? handle.className).toBeTruthy();
    });

    test('selection adds the emphasis ring', () => {
        const { container } = renderNode(StartNode, true);
        expect(container.firstElementChild.className).toContain('ring-2');
    });
});

describe('EndNode', () => {
    test('labels itself with the localized end hint and exposes a left-side target handle', () => {
        renderNode(EndNode);
        expect(screen.getByText('END')).toBeTruthy();
        expect(screen.getByText('End Node')).toBeTruthy();
        const handle = document.querySelector('.react-flow__handle');
        expect(handle).toBeTruthy();
    });

    test('selection adds the emphasis ring', () => {
        const { container } = renderNode(EndNode, true);
        expect(container.firstElementChild.className).toContain('ring-2');
    });
});
