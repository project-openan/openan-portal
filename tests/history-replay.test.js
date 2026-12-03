// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { prepareHistoryReplay } from '../plugins/execution-center/src/history-replay.js';

describe('prepareHistoryReplay', () => {
    it('keeps the frozen agent and each attempt with its task reference', () => {
        const first = { attempt: 1, result: { summary: 'First attempt' } };
        const retry = { attempt: 2, result: { summary: 'Retry' } };
        const second = { attempt: 1, result: { summary: 'Second task' } };
        const tasks = [
            { description: 'Inspect path A', agent: 'Domain Agent' },
            { description: 'Inspect path B', agent: 'Domain Agent' },
        ];
        const replay = prepareHistoryReplay({
            final_psop: { steps: [{ name: 'Diagnose', type: 'AllSuccess', subtasks: tasks }] },
            execution_history: [
                { task_ref: 's0/t1', attempts: { 1: second } },
                { task_ref: 's0/t0', attempts: { 2: retry, 1: first } },
                { task_ref: 's0/t5', attempts: { 1: first } },
            ],
        });

        expect(replay.tasksByStep.get('Diagnose')).toEqual({
            isSelfLoop: false,
            tasks: [
                { ...tasks[1], reference: 's0/t1', attempts: [second] },
                { ...tasks[0], reference: 's0/t0', attempts: [first, retry] },
            ],
        });
    });

    it.each([
        { events_truncated: true },
        { event_coverage: 'gapped' },
        { event_coverage: 'expired_incomplete' },
        { projection_anomaly: true },
        { capture_status: 'degraded' },
    ])('retains the incomplete indicator for %o', detail => {
        expect(prepareHistoryReplay(detail).incomplete).toBe(true);
    });

    it('returns an empty, complete timeline for a legacy record without events', () => {
        const replay = prepareHistoryReplay({ events: [], status: 'success' });
        expect(replay.events).toEqual([]);
        expect(replay.tasksByStep.size).toBe(0);
        expect(replay.incomplete).toBe(false);
    });
});
