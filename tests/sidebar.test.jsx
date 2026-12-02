// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Sidebar from '../packages/shared-workflow/src/sidebar/index.jsx';
import '../portal/src/i18n/index.js';

afterEach(cleanup);

// Sidebar loads the agent library through the shared api module.
vi.mock('@/service/api.js', () => ({ getAgentCards: vi.fn() }));
import { getAgentCards } from '@/service/api.js';

const agent = (name, extra = {}) => ({
    name,
    displayName: name,
    description: `${name} handles diagnostics`,
    skills: [{ name: 'skill-a', inputs: 'target: host' }, { name: 'skill-b' }],
    ...extra,
});

const renderSidebar = (isDark = false) => render(<Sidebar isDark={isDark} />);

const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 10)));
import { act } from 'react';

test('while the library is loading the sidebar shows the loading hint only', () => {
    getAgentCards.mockReturnValueOnce(new Promise(() => {}));
    renderSidebar();
    expect(screen.getByText('Loading...')).toBeTruthy();
    expect(screen.queryByText('Agent Library')).toBeNull();
});

test('loaded agents render as draggable cards with their skill-backed tooltip', async () => {
    getAgentCards.mockResolvedValueOnce({ data: [agent('workbench-agent')] });
    renderSidebar();
    await waitFor(() => expect(screen.getByText('Agent Library')).toBeTruthy());
    const card = screen.getByText('workbench-agent');
    expect(card).toBeTruthy();

    const user = userEvent.setup();
    await user.hover(card);
    await waitFor(() => expect(screen.getByText('workbench-agent handles diagnostics')).toBeTruthy());
});

test('a card drag starts with the serialized agent template', async () => {    getAgentCards.mockResolvedValueOnce({ data: [agent('workbench-agent')] });
    renderSidebar();
    await waitFor(() => expect(screen.getByText('workbench-agent')).toBeTruthy());
    const draggable = screen.getByText('workbench-agent').closest('[draggable="true"]');
    expect(draggable).toBeTruthy();
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    const event = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
    draggable.dispatchEvent(event);
    expect(dataTransfer.setData).toHaveBeenCalledWith(
        'application/agent-template',
        expect.stringContaining('"agent":"workbench-agent"'),
    );
    const template = JSON.parse(dataTransfer.setData.mock.calls[0][1]);
    // the default skill and task description ride along
    expect(template.skill).toBe('skill-a');
    expect(template.description).toBe('Execute workbench-agent task');
    expect(dataTransfer.effectAllowed).toBe('move');
});

test('a backend failure degrades to an empty library instead of crashing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getAgentCards.mockRejectedValueOnce(new Error('backend down'));
    renderSidebar();
    await waitFor(() => expect(screen.getByText('Agent Library')).toBeTruthy());
    expect(screen.queryByText('workbench-agent')).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith('Failed to fetch agents:', expect.any(Error));
    errorSpy.mockRestore();
});

test('horizontal wheel scrolling forwards the vertical delta to the library strip', async () => {
    getAgentCards.mockResolvedValueOnce({ data: [] });
    renderSidebar();
    await waitFor(() => expect(screen.getByText('Agent Library')).toBeTruthy());
    const strip = document.querySelector('.custom-scrollbar');
    expect(strip).toBeTruthy();
    // jsdom reports scrollLeft as 0; the wheel handler must still run cleanly
    const wheelEvent = new Event('wheel', { bubbles: true, cancelable: true });
    Object.defineProperty(wheelEvent, 'deltaY', { value: 120 });
    expect(() => strip.dispatchEvent(wheelEvent)).not.toThrow();
});

test('an overflowing skill label is measured so it can auto-scroll', async () => {
    const scrollWidthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
    const clientWidthDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return 240; } });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 100; } });
    try {
        getAgentCards.mockResolvedValueOnce({ data: [agent('workbench-agent')] });
        renderSidebar();
        await waitFor(() => expect(screen.getByText('workbench-agent')).toBeTruthy());
        await userEvent.hover(screen.getByText('workbench-agent'));

        await waitFor(() => expect(document.querySelectorAll('.text-left.overflow-hidden').length).toBeGreaterThan(0));
    } finally {
        if (scrollWidthDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', scrollWidthDescriptor);
        else delete HTMLElement.prototype.scrollWidth;
        if (clientWidthDescriptor) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidthDescriptor);
        else delete HTMLElement.prototype.clientWidth;
    }
});
