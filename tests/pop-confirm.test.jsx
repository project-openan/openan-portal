// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../portal/src/i18n/index.js';
import DeleteConfirm from '../portal/src/components/common/pop_confirm/index.jsx';

afterEach(cleanup);

const renderConfirm = (onConfirm = vi.fn(), props = {}) =>
    render(<DeleteConfirm onConfirm={onConfirm} {...props}>
        <button>delete item</button>
    </DeleteConfirm>);

test('clicking the trigger opens the popover with the default title and both actions', async () => {
    const user = userEvent.setup();
    renderConfirm();
    await user.click(screen.getByText('delete item'));
    await waitFor(() => expect(screen.getByText('confirm delete?')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy();
});

test('a custom title replaces the default confirm-delete text', async () => {
    const user = userEvent.setup();
    renderConfirm(vi.fn(), { title: 'Remove this user permanently?' });
    await user.click(screen.getByText('delete item'));
    await waitFor(() => expect(screen.getByText('Remove this user permanently?')).toBeTruthy());
});

test('cancel closes the popover without calling onConfirm', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    renderConfirm(onConfirm);
    await user.click(screen.getByText('delete item'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('confirm delete?')).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
});

test('confirm calls onConfirm exactly once and closes the popover', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    renderConfirm(onConfirm);
    await user.click(screen.getByText('delete item'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(screen.queryByText('confirm delete?')).toBeNull());
    expect(onConfirm).toHaveBeenCalledOnce();
});

test('clicking the outside overlay closes the popover', async () => {
    const user = userEvent.setup();
    renderConfirm();
    await user.click(screen.getByText('delete item'));
    await waitFor(() => expect(screen.getByText('confirm delete?')).toBeTruthy());
    // the fixed overlay is the first portal child covering the viewport
    const overlay = document.querySelector('div.fixed.inset-0');
    expect(overlay).toBeTruthy();
    await user.click(overlay);
    await waitFor(() => expect(screen.queryByText('confirm delete?')).toBeNull());
});
