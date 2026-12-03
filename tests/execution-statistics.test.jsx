// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Behavior tests for the execution-statistics sub-view.
 *
 * The view turns GET /rest/v1/orchestrate/execution-records into the six
 * headline cards, the frequency ranking, the status distribution and the
 * per-workflow monthly trend. These tests pin that mapping: record statuses
 * drive the counts, unknown statuses are counted separately, a missing
 * psop_name falls back to psop_id and then to "Unknown", and the trend
 * follows the workflow picked in the selector.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExecutionStatistics from '../plugins/execution-center/src/execution_statistics/index.jsx';
import { PortalProvider } from '@openan/portal-sdk';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import executionEn from '../plugins/execution-center/src/locales/en.json';

// Recharts measures its container through ResizeObserver, which jsdom lacks.
// Report a fixed 800x400 box so the charts (and their tick formatters) render.
class ResizeObserverStub {
    constructor(cb) { this.cb = cb; }
    observe(element) {
        Promise.resolve().then(() => this.cb([{
            target: element,
            contentRect: { width: 800, height: 400, x: 0, y: 0 },
        }], this));
    }
    unobserve() { }
    disconnect() { }
}
window.ResizeObserver = window.ResizeObserver || ResizeObserverStub;

/** Four records: two for Alpha Flow (success, failed), one unnamed running, one archived without a name or date. */
const RECORDS = [
    { execution_id: 'e1', psop_id: 'wf-alpha', psop_name: 'Alpha Flow', status: 'success', started_at: '2026-01-15T10:00:00Z' },
    { execution_id: 'e2', psop_id: 'wf-alpha', psop_name: 'Alpha Flow', status: 'failed', started_at: '2026-02-02T10:00:00Z' },
    { execution_id: 'e3', psop_id: 'wf-beta', status: 'running', started_at: '2026-02-20T10:00:00Z' },
    { execution_id: 'e4', status: 'archived', created_at: '2026-03-01T10:00:00Z' },
];

const apiReturning = payload => ({ get: vi.fn(async () => ({ status: 'success', data: payload })) });
const renderView = (api, isDark = false) => render(
    <PortalProvider value={{ theme: { isDark }, api }}>
        <ExecutionStatistics isDark={isDark} />
    </PortalProvider>
);

beforeEach(async () => {
    localStorage.clear();
    registerPluginI18n('execution-center', { en: executionEn });
    await i18n.changeLanguage('en');
});
afterEach(cleanup);

describe('loading and transport', () => {
    test('asks the execution-records endpoint and shows the localized loading state until it resolves', async () => {
        let resolve;
        const api = { get: vi.fn(() => new Promise(done => { resolve = done; })) };
        renderView(api);

        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/execution-records');
        expect(screen.getByText('Loading...')).toBeTruthy();

        resolve({ status: 'success', data: [] });
        await waitFor(() => expect(screen.queryByText('Loading...')).toBeNull());
    });

    test('a failing request is reported to the console and the view still renders the empty state', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const api = { get: vi.fn(async () => { throw new Error('synthetic outage'); }) };
        renderView(api);

        expect((await screen.findAllByText('No data available')).length).toBe(3);
        expect(errorSpy).toHaveBeenCalledWith('Failed to load execution records:', expect.any(Error));
    });
});

describe('record aggregation', () => {
    test('counts unknown and stopped records separately from successful executions', async () => {
        renderView(apiReturning([
            ...RECORDS,
            { execution_id: 'e5', psop_id: 'wf-beta', status: 'stopped', started_at: '2026-02-21T10:00:00Z' },
        ]));

        await screen.findByText('Execution Frequency Ranking');
        expect(screen.getByText('Success 1 · Failed 1 · Running 1, 5 in total')).toBeTruthy();
        expect(screen.getAllByText('20.0%').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Stopped').length).toBeGreaterThan(0);
        expect(screen.getByText('5 executions across 3 workflows; table shows Top 3 by execution count')).toBeTruthy();
        expect(screen.getByText('Total Executions')).toBeTruthy();
        expect(screen.getByText('Workflows')).toBeTruthy();
        expect(screen.getByText('Success Rate')).toBeTruthy();
        expect(screen.getByText(/Methodology: statistics based on workflow execution records/)).toBeTruthy();
    });

    test('ranks workflows by count, falling back from psop_name to psop_id to Unknown', async () => {
        renderView(apiReturning(RECORDS));
        await screen.findByText('Execution Frequency Ranking');

        const rows = [...screen.getAllByRole('row')].map(row => row.textContent);
        const alphaRow = rows.find(text => text.includes('Alpha Flow'));
        const betaRow = rows.find(text => text.includes('wf-beta'));
        const unknownRow = rows.find(text => text.includes('Unknown'));
        expect(alphaRow).toContain('2');
        expect(alphaRow).toContain('50.0%');
        expect(betaRow).toContain('1');
        expect(unknownRow).toContain('1');
    });

    test('the status distribution lists all three statuses with their counts and shares', async () => {
        renderView(apiReturning(RECORDS));
        await screen.findByText('Status Distribution');

        for (const label of ['Success', 'Failed', 'Running']) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
        // the distribution table and pie labels show 25.0% for the single failed and running records
        expect(screen.getAllByText('25.0%').length).toBeGreaterThanOrEqual(2);
    });
});

describe('monthly trend', () => {
    test('defaults to the first workflow, groups by month and highlights the peak month', async () => {
        renderView(apiReturning(RECORDS));
        await screen.findByText('Monthly Trend');

        // the first workflow becomes selected after the record aggregation settles
        expect(await screen.findByText(/Monthly executions of Alpha Flow \(last 12 months\)/)).toBeTruthy();
        // both Alpha Flow runs are single-execution months; the earliest wins the tie
        expect(await screen.findByText(/Peak month 2026-01 with 1 executions/)).toBeTruthy();
        expect(screen.getAllByText('2026-01').length).toBeGreaterThan(0);
        expect(screen.getAllByText('2026-02').length).toBeGreaterThan(0);
    });

    test('selecting another workflow recomputes the trend for that workflow only', async () => {
        renderView(apiReturning(RECORDS));
        await screen.findByText(/Monthly executions of Alpha Flow \(last 12 months\)/);

        await userEvent.selectOptions(screen.getByRole('combobox'), 'Unknown');
        expect(await screen.findByText(/Monthly executions of Unknown \(last 12 months\)/)).toBeTruthy();
        expect(screen.getAllByText('2026-03').length).toBeGreaterThan(0);
        expect(screen.queryByText('2026-01')).toBeNull();
    });
});

describe('empty and dark states', () => {
    test('an empty record list renders zero cards and the per-section no-data placeholders', async () => {
        renderView(apiReturning([]));
        await screen.findByText('Execution Frequency Ranking');

        expect(screen.getAllByText('No data available').length).toBe(3);
        expect(screen.getByText('0.0%')).toBeTruthy();
        expect(screen.getByText('Success 0 · Failed 0 · Running 0, 0 in total')).toBeTruthy();
    });

    test('dark mode paints the page background and card borders from the dark palette', async () => {
        const { container } = renderView(apiReturning([]), true);
        await screen.findByText('Execution Frequency Ranking');

        expect(container.querySelector('.bg-zinc-950')).toBeTruthy();
        expect(container.querySelector('.border-zinc-800')).toBeTruthy();
    });
});
