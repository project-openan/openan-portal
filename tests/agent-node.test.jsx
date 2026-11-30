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
import { ReactFlowProvider } from '@xyflow/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import AgentNode from '../packages/shared-workflow/src/CustomNodes/AgentNode/index.jsx';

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
