// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0
//
//    Licensed under the Apache License, Version 2.0 (the "License"); you may
//    not use this file except in compliance with the License. You may obtain
//    a copy of the License at
//
//         http://www.apache.org/licenses/LICENSE-2.0
//
//    Unless required by applicable law or agreed to in writing, software
//    distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
//    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
//    License for the specific language governing permissions and limitations
//    under the License.

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { ReactFlowProvider } from '@xyflow/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AgentNode from '../packages/shared-workflow/src/CustomNodes/AgentNode/index.jsx';
import '../portal/src/i18n/index.js';

let node, root;
beforeEach(() => {
    node = document.createElement('div'); document.body.appendChild(node); root = createRoot(node);
});
afterEach(async () => { await act(async () => root.unmount()); node.remove(); });

test('subtask agent names keep their natural letter case', async () => {
    await act(async () => root.render(
        <ReactFlowProvider>
            <AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', subtasks: [{ agent: 'workbench-agent', status: 'completed' }] }} />
        </ReactFlowProvider>));
    const name = [...node.querySelectorAll('span')].find(span => span.textContent === 'workbench-agent');
    expect(name).toBeTruthy();
    expect(name.className).not.toContain('uppercase');
});

test('a running step shows the pulsing status dot, failed turns it rose', async () => {
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', status: 'running', subtasks: [] }} /></ReactFlowProvider>));
    expect(node.querySelector('.animate-ping')).toBeTruthy();
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', status: 'failed', subtasks: [] }} /></ReactFlowProvider>));
    expect(node.querySelector('.animate-ping')).toBeNull();
    expect(node.innerHTML).toContain('bg-rose-500');
});

test('a step without subtasks explains that no work is configured', async () => {
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', subtasks: [] }} /></ReactFlowProvider>));
    expect(node.textContent).toContain('No subtasks configured');
});

test('missing agent and skill fall back to readable placeholders', async () => {
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', subtasks: [{ agent: '', skill: '' }] }} /></ReactFlowProvider>));
    expect(node.textContent).toContain('Agent');
    expect(node.textContent).toContain('No skill specified');
});

test('clicking a subtask reports the subtask to the flow without bubbling to the node', async () => {
    const onSubtaskClick = vi.fn();
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{
            label: 'Diagnose', selectedSubtaskIndex: 1,
            subtasks: [{ agent: 'a1', skill: 's1' }, { agent: 'a2', skill: 's2' }],
            onSubtaskClick,
        }} /></ReactFlowProvider>));
    const [first, second] = [...node.querySelectorAll('button')];
    // the selected subtask carries the emphasis ring
    expect(second.className).toContain('ring-2');
    await act(async () => Simulate.click(first));
    expect(onSubtaskClick).toHaveBeenCalledOnce();
    expect(onSubtaskClick).toHaveBeenCalledWith(0, { agent: 'a1', skill: 's1' });
});

test.each([
    ['SelfLoop', 'SelfLoop: task handled locally, no A2A-T dispatch'],
    ['AnySuccess', 'AnySuccess: step succeeds if any subtask succeeds'],
    ['AllSuccess', 'AllSuccess: step succeeds only if all subtasks succeed'],
])('the %s step type advertises its semantics in the icon title', async (stepType, title) => {
    await act(async () => root.render(
        <ReactFlowProvider><AgentNode id="step-1" selected={false} data={{ label: 'Diagnose', type: stepType, subtasks: [] }} /></ReactFlowProvider>));
    expect(node.querySelector('svg[title]')?.getAttribute('title')).toBe(title);
});
