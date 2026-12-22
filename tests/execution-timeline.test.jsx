// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Behavior tests for the execution timeline.
 *
 * The timeline is a pure projection of the execution event stream: it groups
 * events into steps, pairs agent requests with responses, folds negotiations
 * into the interaction that owns them, renders the workflow header/progress
 * and falls back to a self-loop card for completed steps without external
 * interactions. These tests feed event streams and assert the resulting
 * timeline, not the internal grouping structure.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExecutionTimeline from '../plugins/execution-center/src/timeline/index.jsx';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import executionEn from '../plugins/execution-center/src/locales/en.json';

const FENCE = '```';
const MD = [
    '# Heading One',
    '## Heading Two',
    '### Heading Three',
    '',
    '- bullet **bold**',
    '1. numbered *em*',
    '',
    '`inline`',
    '',
    `${FENCE}js`,
    'const x = 1;',
    FENCE,
    '',
    '[link](https://example.com)',
    '',
    '---',
    '',
    '> quote',
    '',
    '| A | B |',
    '| - | - |',
    '| 1 | 2 |',
].join('\n');

const renderTimeline = (events, props = {}) => render(
    <ExecutionTimeline events={events} isDark={false} isRunning={props.isRunning ?? false} />
);

beforeAll(() => {
    registerPluginI18n('execution-center', { en: executionEn });
});

beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await i18n.changeLanguage('en');
});
afterEach(cleanup);

test('an empty event stream renders the idle placeholder', () => {
    renderTimeline([]);
    expect(screen.getByText('Waiting to execute')).toBeTruthy();
    expect(screen.getByText('Execution progress will be shown here after a workflow runs')).toBeTruthy();
});

describe('step grouping and status', () => {
    test('a completed step is collapsed by default, a running step stays open', () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Alpha Flow', steps: 2 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Receive' } },
            { type: 'step_complete', timestamp: 1010, data: {} },
            { type: 'step_start', timestamp: 1020, data: { step: 'Plan' } },
        ]);

        expect(screen.getByText('Alpha Flow')).toBeTruthy();
        // completed steps hide their body until expanded
        expect(screen.queryByText('1 interactions')).toBeNull();
        expect(screen.getByText('Running')).toBeTruthy();
    });

    test('events without a step are attributed through the agent → step mapping', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Mapping', steps: 1 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Collect' } },
            { type: 'task_request', timestamp: 1001, data: { step: 'Collect', agent: 'leader', task: 'delegate' } },
            { type: 'agent_request', timestamp: 1002, data: { agent: 'leader', request: 'call the agent' } },
            { type: 'agent_response', timestamp: 1003, data: { agent: 'leader', text: 'answer from the agent' } },
            { type: 'step_complete', timestamp: 1090, data: {} },
        ]);

        // the single step carries one interaction, revealed after expanding it
        await userEvent.click(screen.getByText('Collect'));
        expect(screen.getByText('REQUEST')).toBeTruthy();
        expect(screen.getByText('RESPONSE')).toBeTruthy();
    });

    test('an agent event without a step lands on the step that delegated to that agent', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Parallel', steps: 2 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'First' } },
            { type: 'task_request', timestamp: 1001, data: { step: 'First', agent: 'leader' } },
            { type: 'step_start', timestamp: 1002, data: { step: 'Second' } },
            { type: 'agent_request', timestamp: 1003, data: { agent: 'leader', request: 'go first' } },
            { type: 'step_complete', timestamp: 1100, data: { step: 'First' } },
        ]);

        // the later running step owns no interaction; the request belongs to First
        expect(screen.queryByText('REQUEST')).toBeNull();
        await userEvent.click(screen.getByText('First'));
        expect(screen.getByText('REQUEST')).toBeTruthy();
    });
});

describe('workflow header and progress', () => {
    test('reports completed and failed steps, total progress and the elapsed duration', () => {
        const { container } = renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Progress Flow', steps: 3 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'A' } },
            { type: 'step_complete', timestamp: 1090, data: {} },
            { type: 'step_start', timestamp: 1090, data: { step: 'B' } },
            { type: 'error', timestamp: 1110, data: { step: 'B', error: 'boom' } },
            { type: 'step_start', timestamp: 1120, data: { step: 'C' } },
            { type: 'step_complete', timestamp: 1130, data: {} },
            { type: 'complete', timestamp: 1200, data: {} },
        ]);

        const text = container.textContent;
        expect(text).toContain('Completed');
        expect(text).toContain('2/3 steps');
        expect(text).toContain('(1 failed)');
        expect(text).toContain('3m 20s');
        // progress bar width follows the completed/total ratio
        expect(container.querySelector('[style*="66.6"]')).toBeTruthy();
    });

    test('a cancelled workflow is labelled cancelled, not completed', () => {
        const { container } = renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Stopped Flow', steps: 1 } },
            { type: 'cancelled', timestamp: 1010, data: {} },
        ]);

        expect(container.textContent).toContain('Cancelled');
        expect(container.textContent).not.toContain('Completed');
    });

    test('a dispatch error marks the workflow failed', () => {
        const { container } = renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Broken Flow', steps: 0 } },
            { type: 'dispatch_error', timestamp: 1010, data: { error: 'no host' } },
        ]);

        expect(container.textContent).toContain('Failed');
        expect(container.textContent).toContain('Broken Flow');
    });
});

describe('agent interactions and protocol cards', () => {
    const interactionEvents = () => [
        { type: 'start', timestamp: 1000, data: { workflow: 'Deep Flow', steps: 1 } },
        { type: 'step_start', timestamp: 1000, data: { step: 'Receive' } },
        { type: 'task_request', timestamp: 1001, data: { step: 'Receive', agent: 'leader', task: 'delegate' } },
        {
            type: 'agent_request',
            timestamp: 1002,
            data: { agent: 'leader', request: '**request** text', metadata: { 'https://tmforum.org/extension': 'tm' } },
        },
        { type: 'agent_response', timestamp: 1003, data: { agent: 'leader', text: MD } },
        { type: 'negotiation_request', timestamp: 1004, data: { agent: 'leader', concern: 'why this agent?' } },
        { type: 'negotiation_resolved', timestamp: 1005, data: { agent: 'leader', clarification: 'because it fits' } },
        { type: 'negotiation_failed', timestamp: 1006, data: { agent: 'leader', reason: 'the agent timed out' } },
        { type: 'route_decision', timestamp: 1007, data: { step: 'Receive', next: 'Plan', reason: 'intent match' } },
        { type: 'step_complete', timestamp: 1090, data: {} },
    ];

    test('the expanded step renders request/response cards with their protocol metadata', async () => {
        renderTimeline(interactionEvents());
        await userEvent.click(screen.getByText('Receive'));

        expect(screen.getByText('leader')).toBeTruthy();
        expect(screen.getByText('REQUEST')).toBeTruthy();
        expect(screen.getByText('RESPONSE')).toBeTruthy();

        // expanding the request card surfaces the A2A extension headers
        await userEvent.click(screen.getByText('REQUEST'));
        expect(screen.getByText('extension')).toBeTruthy();
        expect(screen.getByText('https://tmforum.org/extension:')).toBeTruthy();
    });

    test('the response card renders markdown only after its text part is opened', async () => {
        renderTimeline(interactionEvents());
        await userEvent.click(screen.getByText('Receive'));
        await userEvent.click(screen.getByText('RESPONSE'));

        // the response body starts collapsed
        expect(screen.queryByText('Heading One')).toBeNull();
        await userEvent.click(screen.getByText('Text Part'));

        expect(screen.getByText('Heading One')).toBeTruthy();
        expect(screen.getByText('Heading Two')).toBeTruthy();
        expect(screen.getByText('Heading Three')).toBeTruthy();
        expect(screen.getByText('bold')).toBeTruthy();
        expect(screen.getByText('em')).toBeTruthy();
        expect(screen.getByText('inline')).toBeTruthy();
        expect(screen.getByText('const x = 1;')).toBeTruthy();
        expect(screen.getByRole('link', { name: 'link' })).toBeTruthy();
        expect(screen.getByText('quote')).toBeTruthy();
        expect(screen.getByText('A')).toBeTruthy();
        expect(screen.getByText('2')).toBeTruthy();
    });

    test('negotiation rounds collapse behind a counter and show each round outcome', async () => {
        renderTimeline(interactionEvents());
        await userEvent.click(screen.getByText('Receive'));

        expect(screen.getByText(/Negotiation \(3 rounds\)/)).toBeTruthy();
        expect(screen.queryByText(/why this agent\?/)).toBeNull();

        await userEvent.click(screen.getByText(/Negotiation \(3 rounds\)/));
        expect(screen.getByText('why this agent?')).toBeTruthy();
        expect(screen.getByText('because it fits')).toBeTruthy();
        expect(screen.getByText('the agent timed out')).toBeTruthy();
    });

    test('route decisions are shown with source, target and reason', async () => {
        renderTimeline(interactionEvents());
        await userEvent.click(screen.getByText('Receive'));

        expect(screen.getByText(/Route:/)).toBeTruthy();
        expect(screen.getByText('Plan')).toBeTruthy();
        expect(screen.getByText('intent match')).toBeTruthy();
    });

    test('authorization and notification interactions render as request cards', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Gated Flow', steps: 1 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Gate' } },
            { type: 'authorization_request', timestamp: 1001, data: { agent: 'leader', scope: 'write' } },
            { type: 'notification', timestamp: 1002, data: { agent: 'leader', message: 'heads up' } },
            { type: 'step_complete', timestamp: 1090, data: {} },
        ]);

        await userEvent.click(screen.getByText('Gate'));
        expect(screen.getAllByText('REQUEST').length).toBe(2);
        expect(screen.queryByText('RESPONSE')).toBeNull();
    });
});

describe('outputs and failures', () => {
    test('a failed step reveals its error message', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Failing Flow', steps: 1 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Plan' } },
            { type: 'error', timestamp: 1010, data: { step: 'Plan', error: 'planner exploded' } },
        ]);

        expect(screen.getAllByText('Failed').length).toBeGreaterThan(0);
        // failed steps start expanded, so the error is visible immediately
        expect(screen.getByText('planner exploded')).toBeTruthy();
        await userEvent.click(screen.getByText('Plan'));
        expect(screen.queryByText('planner exploded')).toBeNull();
    });

    test('a completed step without interactions becomes a self-loop whose object output expands', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Local Flow', steps: 1 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Local' } },
            { type: 'task_response', timestamp: 1001, data: { step: 'Local', task: 'summarise', output: 'local result' } },
            { type: 'step_complete', timestamp: 1010, data: {} },
        ]);

        expect(screen.getByText('SELF-LOOP')).toBeTruthy();
        await userEvent.click(screen.getByText('Local'));
        expect(screen.getByText('Self-Loop (Local Processing)')).toBeTruthy();
        expect(screen.queryByText('local result')).toBeNull();

        await userEvent.click(screen.getByText('Self-Loop (Local Processing)'));
        expect(screen.getByText('summarise')).toBeTruthy();
        expect(screen.getByText('local result')).toBeTruthy();
    });

    test('step results from task_status_changed and step_complete feed the self-loop body', async () => {
        renderTimeline([
            { type: 'start', timestamp: 1000, data: { workflow: 'Status Flow', steps: 2 } },
            { type: 'step_start', timestamp: 1000, data: { step: 'Status' } },
            { type: 'task_status_changed', timestamp: 1001, data: { step: 'Status', result: 'status result' } },
            { type: 'step_complete', timestamp: 1010, data: {} },
            { type: 'step_start', timestamp: 1020, data: { step: 'Results' } },
            { type: 'step_complete', timestamp: 1030, data: { results: 'results payload' } },
        ]);

        await userEvent.click(screen.getByText('Status'));
        await userEvent.click(screen.getByText('Results'));
        let selfLoops = screen.getAllByText('Self-Loop (Local Processing)');
        await userEvent.click(selfLoops[0]);
        expect(screen.getByText('status result')).toBeTruthy();
        selfLoops = screen.getAllByText('Self-Loop (Local Processing)');
        await userEvent.click(selfLoops[1]);
        expect(screen.getByText('results payload')).toBeTruthy();
    });

    test('a running step reports a live duration', () => {
        const { container } = renderTimeline([
            { type: 'start', timestamp: Date.now() / 1000 - 65, data: { workflow: 'Live Flow', steps: 2 } },
            { type: 'step_start', timestamp: Date.now() / 1000 - 65, data: { step: 'Long' } },
        ], { isRunning: true });

        expect(container.textContent).toContain('Running');
        expect(container.textContent).toMatch(/1m \d+s/);
    });
});
