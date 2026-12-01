// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../portal/src/i18n/index.js';
import WorkflowLoader from '../packages/shared-workflow/src/loading/index.jsx';
import ToolbarLite from '../packages/shared-workflow/src/toolbar_lite/index.jsx';

afterEach(cleanup);

describe('WorkflowLoader', () => {
    test('shows the localized default loading and initializing messages in dark mode', () => {
        render(<WorkflowLoader />);
        expect(screen.getByText('Loading Workflow')).toBeTruthy();
        expect(screen.getByText('Initializing data...')).toBeTruthy();
    });

    test('custom messages override the defaults', () => {
        render(<WorkflowLoader loadingMessage="Fetching run #42" subMessage="hold on" />);
        expect(screen.getByText('Fetching run #42')).toBeTruthy();
        expect(screen.getByText('hold on')).toBeTruthy();
    });

    test('light mode drops the dark background class', () => {
        const { container } = render(<WorkflowLoader isDark={false} />);
        expect(container.firstElementChild.className).toContain('bg-slate-50');
    });
});

describe('ToolbarLite', () => {
    test('the fit-view button reports clicks to the flow owner', async () => {
        const onFitView = vi.fn();
        render(<ToolbarLite onFitView={onFitView} isDark />);
        await userEvent.click(screen.getByTitle('Fit View'));
        expect(onFitView).toHaveBeenCalledOnce();
    });
});
