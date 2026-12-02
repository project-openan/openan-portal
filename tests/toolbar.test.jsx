// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Toolbar from '../packages/shared-workflow/src/toolbar/index.jsx';
import '../portal/src/i18n/index.js';

afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

// Toolbar exports through @/service/api.js — mock that boundary.
vi.mock('@/service/api.js', () => ({ createWorkflow: vi.fn() }));
import { createWorkflow } from '@/service/api.js';

// A canvas that passes validation: an agent step wired to the end node.
const validNodes = [
    { id: 'step1', type: 'agentNode', data: { agent: 'agent-1', skill: 'scan' } },
    { id: 'endNode', type: 'endNode', data: {} },
];
const validEdges = [{ id: 'e1', source: 'step1', target: 'endNode' }];

const renderToolbar = (props = {}) =>
    render(<Toolbar
        nodes={validNodes}
        edges={validEdges}
        workflowId={undefined}
        workflowName="Net Recovery"
        workflowDescription="Recover broken links"
        onCancel={vi.fn()}
        onClear={vi.fn()}
        onFitView={vi.fn()}
        onSaveSuccess={vi.fn()}
        {...props}
    />);

const click = async el => { const user = userEvent.setup(); await user.click(el); };

describe('canvas-level actions', () => {
    test('back and fit-view report to the flow owner', async () => {
        const onCancel = vi.fn(), onFitView = vi.fn();
        renderToolbar({ onCancel, onFitView });
        await click(screen.getByText('Back'));
        expect(onCancel).toHaveBeenCalledOnce();
        await click(screen.getByTitle('Fit View'));
        expect(onFitView).toHaveBeenCalledOnce();
    });

    test('clear canvas is applied immediately', async () => {
        const onClear = vi.fn();
        renderToolbar({ onClear });
        await click(screen.getByText('Clear Canvas'));
        expect(onClear).toHaveBeenCalledOnce();
    });
});

describe('save flow with an existing workflow id (no modal)', () => {
    test('a valid canvas is exported as PSOP and reported as success', async () => {
        createWorkflow.mockResolvedValueOnce({});
        const onSaveSuccess = vi.fn();
        renderToolbar({ workflowId: 'wf-42', onSaveSuccess });
        await click(screen.getByText('Save'));
        await waitFor(() => expect(createWorkflow).toHaveBeenCalledOnce());
        const psop = createWorkflow.mock.calls[0][0];
        expect(psop).toMatchObject({ id: 'wf-42', name: 'Net Recovery', description: 'Recover broken links' });
        expect(psop.steps).toHaveLength(1);
        // the flow's end node maps to the engine's 'end' target verbatim
        expect(psop.steps[0].next).toEqual([{ step: 'endNode', condition: '' }]);
        await waitFor(() => expect(screen.getByText('Workflow saved successfully')).toBeTruthy());
        expect(onSaveSuccess).toHaveBeenCalledOnce();
    });

    test('a rejected save surfaces the failure toast and keeps the canvas untouched', async () => {
        createWorkflow.mockRejectedValueOnce(new Error('backend down'));
        renderToolbar({ workflowId: 'wf-42' });
        await click(screen.getByText('Save'));
        await waitFor(() => expect(screen.getByText('Save failed, please check backend service')).toBeTruthy());
    });

    test.each([
        ['an empty canvas is refused', { nodes: [] }, 'Canvas cannot be empty'],
        ['an agent step without an agent is refused', { nodes: [
            { id: 'step1', type: 'agentNode', data: { skill: 'scan' } }, { id: 'endNode', type: 'endNode', data: {} },
        ], edges: validEdges }, 'Node validation failed'],
        ['an agent step without a skill is refused', { nodes: [
            { id: 'step1', type: 'agentNode', data: { agent: 'agent-1' } }, { id: 'endNode', type: 'endNode', data: {} },
        ], edges: validEdges }, 'Node validation failed: Skill must be selected'],
        ['a step without an outgoing connection is refused', { nodes: [
            { id: 'step1', type: 'agentNode', data: { agent: 'agent-1', skill: 'scan' } },
            { id: 'step2', type: 'agentNode', data: { agent: 'agent-1', skill: 'scan' } },
            { id: 'endNode', type: 'endNode', data: {} },
        ], edges: [...validEdges, { id: 'e2', source: 'step1', target: 'endNode' }] }, 'Node missing output connection: Please complete the topology'],
        ['a workflow without an end node is refused', { nodes: [
            { id: 'step1', type: 'agentNode', data: { agent: 'agent-1', skill: 'scan' } },
        ], edges: validEdges }, 'Workflow missing an End Node'],
    ])('%s', async (_name, overrides, expectedMessage) => {
        renderToolbar({ workflowId: 'wf-42', ...overrides });
        await click(screen.getByText('Save'));
        await waitFor(() => expect(screen.getByText(expectedMessage)).toBeTruthy());
        expect(createWorkflow).not.toHaveBeenCalled();
    });

    test('a validation toast can be dismissed with its close button', async () => {
        renderToolbar({ workflowId: 'wf-42', nodes: [] });
        await click(screen.getByText('Save'));
        await waitFor(() => expect(screen.getByText('Canvas cannot be empty')).toBeTruthy());
        await click(screen.getByText('Canvas cannot be empty').parentElement.querySelector('button'));
        await waitFor(() => expect(screen.queryByText('Canvas cannot be empty')).toBeNull());
    });
});

describe('save flow without a workflow id (modal)', () => {
    test('save opens the naming modal pre-filled from the workflow props', async () => {
        renderToolbar();
        await click(screen.getByText('Save'));
        expect(screen.getByText('Save Workflow')).toBeTruthy();
        expect(screen.getByDisplayValue('Net Recovery')).toBeTruthy();
        expect(screen.getByDisplayValue('Recover broken links')).toBeTruthy();
    });

    test('an empty name disables the confirm button', async () => {
        renderToolbar({ workflowName: '' });
        await click(screen.getByText('Save'));
        const confirm = screen.getByRole('button', { name: 'Confirm' });
        expect(confirm.disabled).toBe(true);
    });

    test('confirming the modal exports under the typed name and closes it', async () => {
        createWorkflow.mockResolvedValueOnce({});
        renderToolbar({ workflowName: '', workflowDescription: '' });
        await click(screen.getByText('Save'));
        const user = userEvent.setup();
        await user.type(screen.getByPlaceholderText('e.g. Network Link Auto Recovery'), 'Typed Name');
        await click(screen.getByRole('button', { name: 'Confirm' }));
        await waitFor(() => expect(createWorkflow).toHaveBeenCalledOnce());
        expect(createWorkflow.mock.calls[0][0].name).toBe('Typed Name');
        await waitFor(() => expect(screen.queryByText('Save Workflow')).toBeNull());
    });

    test('cancelling the modal clears the form without exporting', async () => {
        renderToolbar();
        await click(screen.getByText('Save'));
        await click(screen.getByRole('button', { name: 'Cancel' }));
        await waitFor(() => expect(screen.queryByText('Save Workflow')).toBeNull());
        expect(createWorkflow).not.toHaveBeenCalled();
    });

    test('typing a scenario description into the modal feeds the exported workflow', async () => {
        createWorkflow.mockResolvedValueOnce({});
        renderToolbar({ workflowName: 'Recovery', workflowDescription: '' });
        await click(screen.getByText('Save'));
        const user = userEvent.setup();
        await user.type(screen.getByPlaceholderText('e.g. Automatically diagnose and trigger recovery when a network link fails...'), 'Link down scenario');
        await click(screen.getByRole('button', { name: 'Confirm' }));
        await waitFor(() => expect(createWorkflow).toHaveBeenCalledOnce());
        expect(createWorkflow.mock.calls[0][0].description).toBe('Link down scenario');
    });

    test('a synchronously failing export is logged instead of crashing the toolbar', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        createWorkflow.mockImplementationOnce(() => { throw new Error('serializer exploded'); });
        renderToolbar({ workflowId: 'wf-42' });
        await click(screen.getByText('Save'));
        expect(errorSpy).toHaveBeenCalledWith('Upload failed', expect.any(Error));
        expect(screen.queryByText('Workflow saved successfully')).toBeNull();
        errorSpy.mockRestore();
    });

    test('clicking the backdrop closes the modal', async () => {
        renderToolbar();
        await click(screen.getByText('Save'));
        const backdrop = document.querySelector('div.absolute.inset-0');
        expect(backdrop).toBeTruthy();
        await click(backdrop);
        await waitFor(() => expect(screen.queryByText('Save Workflow')).toBeNull());
    });
});
