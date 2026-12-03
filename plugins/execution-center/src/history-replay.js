// SPDX-License-Identifier: Apache-2.0

const REPLAY_EVENT_TYPES = new Set([
    'step_start', 'step_complete', 'task_request', 'task_response', 'task_status_changed',
    'agent_request', 'agent_response', 'agent_status_update', 'agent_artifact_update',
    'negotiation_request', 'negotiation_resolved', 'negotiation_failed',
    'start', 'complete', 'error', 'close', 'cancelled', 'dispatch_error', 'dispatch_result',
    'workflow_complete',
]);

export function prepareHistoryReplay(record) {
    const events = (record.events ?? []).filter(event => REPLAY_EVENT_TYPES.has(event.type));
    const steps = record.final_psop?.steps ?? [];
    const tasksByStep = new Map();
    for (const execution of record.execution_history ?? []) {
        const reference = /^s(\d+)\/t(\d+)$/.exec(execution.task_ref);
        if (!reference) continue;
        const step = steps[Number(reference[1])];
        const task = step?.subtasks?.[Number(reference[2])];
        if (!task) continue;

        const attempts = Object.values(execution.attempts ?? {})
            .sort((first, second) => first.attempt - second.attempt);
        if (attempts.length === 0) attempts.push(execution);
        if (!tasksByStep.has(step.name)) {
            tasksByStep.set(step.name, { isSelfLoop: step.type === 'SelfLoop', tasks: [] });
        }
        tasksByStep.get(step.name).tasks.push({
            reference: execution.task_ref,
            description: task.description || task.skill || execution.task_ref,
            agent: task.agent,
            attempts,
        });
    }
    return {
        events,
        tasksByStep,
        incomplete: Boolean(record.events_truncated || record.projection_anomaly ||
            record.capture_status === 'degraded' ||
            ['gapped', 'expired_incomplete'].includes(record.event_coverage)),
    };
}
