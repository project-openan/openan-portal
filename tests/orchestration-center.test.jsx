// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Behavior tests for the orchestration-center shell.
 *
 * The plugin offers four ways into a workflow (solution-package import, graph
 * builder, natural-language generation, template import), plus a browse/manage
 * view. These tests drive the real component through those entry points and
 * assert what the user sees and which backend calls the plugin makes; the
 * shared workflow canvas is replaced by a stub that records its mode and
 * exposes the cancel/save callbacks the shell wires to it.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const topology = vi.hoisted(() => ({ nodes: [], edges: [] }));
vi.mock('@openan/shared-workflow', async () => {
    const { createElement } = await import('react');
    return {
        UnifiedWorkflow: props => createElement('div', { 'data-testid': 'unified-flow', 'data-mode': props.mode },
            createElement('button', { type: 'button', 'data-action': 'cancel', onClick: () => props.onCancel?.() }, 'cancel-flow'),
            createElement('button', { type: 'button', 'data-action': 'save', onClick: () => props.onSaveSuccess?.() }, 'save-flow')),
        transformWorkflowToReactFlow: () => topology,
    };
});

import OrchestrationCenter from '../plugins/orchestration-center/src/index.jsx';
import { PortalProvider } from '@openan/portal-sdk';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import orchestrationEn from '../plugins/orchestration-center/src/locales/en.json';

const WORKFLOWS = [
    { workflow_id: 'wf-a', name: 'Alpha Flow', tags: ['ran'], description: 'alpha description' },
    { workflow_id: 'wf-b', name: 'Beta Flow', tags: [], description: 'beta description' },
];
const TEMPLATES = [
    { id: 'tpl-1', name: 'RAN Template', description: 'RAN blueprint', step_count: 4, agent_count: 2, tags: ['ran', 'energy', 'x', 'dropped'] },
];
const DETAIL = { id: 'wf-a', name: 'Alpha Flow', description: 'alpha detail' };
const PACKAGE = { pdf_filename: 'pkg-1.pdf', workflow_id: 'wf-sp', chapter_count: 2, created_at: '2026-10-15T08:00:00Z' };

let api;
const ok = data => ({ status: 'success', data });
const defaultGet = async url => {
    if (url.endsWith('/workflows')) return ok(WORKFLOWS);
    if (url.endsWith('/templates')) return ok(TEMPLATES);
    if (url.endsWith('/agent-cards')) return ok([{ name: 'leader' }]);
    if (url.endsWith('/solution-packages')) return ok([PACKAGE]);
    if (url.includes('/workflows/')) return ok(DETAIL);
    return ok([]);
};
const defaultPost = async url => {
    if (url.includes('/parse-pdf')) return ok({ content: 'parsed plan' });
    if (url.includes('/generate-from-preflow')) return ok({ id: 'wf-gen', name: 'Generated Flow' });
    if (url.includes('/generate-from-intent')) return ok({ id: 'wf-intent', name: 'Intent Flow' });
    if (url.includes('/import')) return ok({ id: 'wf-tpl', name: 'RAN Template', description: 'from template' });
    return ok({});
};
const defaultDelete = async () => ok(null);

const mount = ({ get = defaultGet, post = defaultPost, del = defaultDelete, portalI18n = i18n } = {}) => {
    api = { get: vi.fn(get), post: vi.fn(post), delete: vi.fn(del) };
    return render(
        <PortalProvider value={{ theme: { isDark: false }, api, i18n: portalI18n }}>
            <OrchestrationCenter />
        </PortalProvider>
    );
};
const card = label => screen.getByText(label).closest('button');
const flowMode = () => screen.getByTestId('unified-flow').getAttribute('data-mode');

beforeEach(async () => {
    localStorage.clear();
    registerPluginI18n('orchestration-center', { en: orchestrationEn });
    await i18n.changeLanguage('en');
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(cleanup);

describe('welcome view', () => {
    test('registers its locale on the portal i18n instance and offers every build method', async () => {
        mount();
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
        expect(i18n.hasResourceBundle('en', 'orchestration-center')).toBe(true);
        for (const label of ['SolutionPackage Import', 'Graph Builder', 'Natural Language Orchestration', 'Workflow Viewer']) {
            expect(card(label)).toBeTruthy();
        }
        expect(screen.getByText('Manage Workflows')).toBeTruthy();
    });

    test('lists fetched templates with their step/agent counts and the first three tags', async () => {
        mount();
        expect(await screen.findByText('RAN Template')).toBeTruthy();
        expect(screen.getByText('RAN blueprint')).toBeTruthy();
        expect(screen.getByText('4 steps')).toBeTruthy();
        expect(screen.getByText('2 agents')).toBeTruthy();
        expect(screen.getByText('ran')).toBeTruthy();
        expect(screen.getByText('energy')).toBeTruthy();
        expect(screen.getByText('x')).toBeTruthy();
        expect(screen.queryByText('dropped')).toBeNull();
    });

    test('list failures are logged without breaking the welcome view', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ get: async () => { throw new Error('synthetic outage'); } });

        expect(await screen.findByText('Build Workflow')).toBeTruthy();
        expect(errorSpy).toHaveBeenCalledWith('Failed to obtain PSOP list:', expect.any(Error));
        expect(errorSpy).toHaveBeenCalledWith('Failed to fetch templates:', expect.any(Error));
        expect(screen.queryByText('Manage Workflows')).toBeNull();
    });

    test('an empty portal i18n context is tolerated (bundle mode without a shared instance)', async () => {
        mount({ portalI18n: undefined });
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });
});

describe('browse view', () => {
    const openBrowse = async () => {
        mount();
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Workflow Viewer'));
        await screen.findByPlaceholderText('Filter workflows...');
    };

    test('groups workflows, filters by name and falls back to the no-tags label', async () => {
        await openBrowse();
        expect(screen.getByText('Other')).toBeTruthy(); // workflows without a source group
        expect(screen.getByText('Alpha Flow')).toBeTruthy();
        expect(screen.getByText('Beta Flow')).toBeTruthy();
        expect(screen.getByText('No tags')).toBeTruthy();
        expect(screen.getByText('ran')).toBeTruthy();

        await userEvent.type(screen.getByPlaceholderText('Filter workflows...'), 'Beta');
        expect(screen.queryByText('Alpha Flow')).toBeNull();
        expect(screen.getByText('Beta Flow')).toBeTruthy();
    });

    test('shows the empty state when the backend has no workflows, and returns to the options', async () => {
        mount({ get: async url => (url.endsWith('/workflows') ? ok([]) : ok([])) });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Workflow Viewer'));

        expect(await screen.findByText('No workflows yet')).toBeTruthy();
        expect(screen.getByText('Select a workflow to view')).toBeTruthy();
        await userEvent.click(screen.getByText('Back to Build & Manage Workflow'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });

    test('selecting a workflow loads its detail, toggles config and preview/edit modes', async () => {
        const { container } = mount();
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Workflow Viewer'));
        await userEvent.click(screen.getByText('Alpha Flow'));
        await screen.findByTestId('unified-flow');

        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/workflows/wf-a');
        expect(flowMode()).toBe('view');
        expect(container.querySelector('textarea')).toBeNull();

        // open the raw-config side panel through the toolbar toggle
        const toolbar = screen.getByText('Edit').closest('button').parentElement;
        await userEvent.click(toolbar.querySelector('button'));
        expect(container.querySelector('textarea').value).toContain('name: Alpha Flow'); // js-yaml dump of the workflow

        // switch the canvas into edit mode and back
        await userEvent.click(screen.getByText('Edit'));
        expect(flowMode()).toBe('edit');
        await userEvent.click(screen.getByText('Preview'));
        expect(flowMode()).toBe('view');

        // the canvas save callback refreshes the workflow list; cancel returns to view mode
        const before = api.get.mock.calls.filter(([url]) => url.endsWith('/workflows')).length;
        await userEvent.click(screen.getByText('save-flow'));
        await waitFor(() => expect(api.get.mock.calls.filter(([url]) => url.endsWith('/workflows')).length).toBe(before + 1));
        await userEvent.click(screen.getByText('Edit'));
        await userEvent.click(screen.getByText('cancel-flow'));
        expect(flowMode()).toBe('view');
    });

    test('deleting the selected workflow asks for confirmation, calls DELETE and resets to welcome', async () => {
        await openBrowse();
        await userEvent.click(screen.getByText('Alpha Flow'));
        await screen.findByTestId('unified-flow');

        const row = screen.getByText('Alpha Flow').closest('.group');
        await userEvent.click(row.querySelector('button'));
        expect(screen.getByText('Delete Workflow')).toBeTruthy();

        // cancel first: nothing is deleted
        const dialog = screen.getByText('Delete Workflow').closest('.fixed');
        await userEvent.click(dialog.querySelectorAll('button')[0]);
        expect(screen.queryByText('Delete Workflow')).toBeNull();
        expect(api.delete).not.toHaveBeenCalled();

        // confirm: the record is deleted and the shell returns to the welcome view
        await userEvent.click(screen.getByText('Alpha Flow').closest('.group').querySelector('button'));
        await userEvent.click(screen.getByText('Delete Workflow').closest('.fixed').querySelectorAll('button')[1]);
        await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/rest/v1/orchestrate/workflows/wf-a'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });

    test('a failing delete is logged and the dialog closes without losing the list', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ del: async () => { throw new Error('delete outage'); } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Workflow Viewer'));
        await userEvent.click(screen.getByText('Alpha Flow'));
        await screen.findByTestId('unified-flow');

        await userEvent.click(screen.getByText('Alpha Flow').closest('.group').querySelector('button'));
        await userEvent.click(screen.getByText('Delete Workflow').closest('.fixed').querySelectorAll('button')[1]);
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to delete PSOP:', expect.any(Error)));
        expect(screen.queryByText('Delete Workflow')).toBeNull();
        expect(screen.getByText('Beta Flow')).toBeTruthy();
    });

    test('a failing detail request is logged and keeps the browse view usable', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ get: async url => {
            if (url.endsWith('/workflows')) return ok(WORKFLOWS);
            if (url.endsWith('/templates')) return ok([]);
            throw new Error('detail outage');
        } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Workflow Viewer'));
        await userEvent.click(screen.getByText('Alpha Flow'));

        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to obtain PSOP details:', expect.any(Error)));
        expect(screen.getByText('Beta Flow')).toBeTruthy();
    });
});

describe('template import', () => {
    test('imports a template straight into the editor', async () => {
        mount();
        await screen.findByText('RAN Template');
        await userEvent.click(screen.getByText('RAN Template').closest('button'));

        expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/templates/tpl-1/import');
        expect(await screen.findByTestId('unified-flow')).toBeTruthy();
        expect(flowMode()).toBe('edit');
        expect(screen.getByText('RAN Template')).toBeTruthy();

        // no backend selection is attached, so cancelling returns to the options
        await userEvent.click(screen.getByText('cancel-flow'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });

    test('a failing template import is logged and keeps the welcome view', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ post: async url => {
            if (url.includes('/import')) throw new Error('import outage');
            return ok({});
        } });
        await screen.findByText('RAN Template');
        await userEvent.click(screen.getByText('RAN Template').closest('button'));

        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to import template:', expect.any(Error)));
        expect(screen.getByText('Build Workflow')).toBeTruthy();
    });
});

describe('graph builder and editor', () => {
    test('the graph builder opens an empty editor and its config panel can be toggled', async () => {
        const { container } = mount();
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Graph Builder'));

        expect(await screen.findByTestId('unified-flow')).toBeTruthy();
        expect(flowMode()).toBe('edit');
        expect(screen.getByText('New Design')).toBeTruthy();

        // the raw-config panel starts collapsed and expands on click
        const configPanel = () => container.querySelector('textarea').parentElement.className;
        expect(configPanel()).toContain('w-0');
        await userEvent.click(container.querySelector('button.absolute'));
        expect(configPanel()).toContain('w-1/3');

        await userEvent.click(screen.getByText('cancel-flow'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });
});

describe('natural-language orchestration', () => {
    const openAi = async () => {
        mount();
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Natural Language Orchestration'));
        await screen.findAllByText('AI Orchestrator');
    };

    test('generates a workflow from the prompt and opens it in the editor', async () => {
        await openAi();
        const prompt = screen.getByPlaceholderText('...');
        await userEvent.type(prompt, 'build an energy saving flow');
        await userEvent.click(screen.getByText('Generate'));

        expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/generate-from-intent', {
            user_intent: 'build an energy saving flow',
            workflow_name: 'Generated Workflow',
        });
        expect(await screen.findByTestId('unified-flow')).toBeTruthy();
        expect(flowMode()).toBe('edit');
        expect(screen.getByText('New Design')).toBeTruthy();
    });

    test('an empty prompt is ignored and a rejected request is logged', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ post: async url => {
            if (url.includes('/generate-from-intent')) throw new Error('model down');
            return ok({});
        } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Natural Language Orchestration'));
        await userEvent.click(screen.getByText('Generate'));
        expect(api.post).not.toHaveBeenCalled();

        await userEvent.type(screen.getByPlaceholderText('...'), 'failing intent');
        await userEvent.click(screen.getByText('Generate'));
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Generate failed:', expect.any(Error)));
        expect(screen.getAllByText('AI Orchestrator').length).toBeGreaterThan(0);
    });

    test('an error envelope from the generator is surfaced through the same failure path', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount({ post: async url => {
            if (url.includes('/generate-from-intent')) return { status: 'error', message: 'model unavailable' };
            return ok({});
        } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('Natural Language Orchestration'));
        await userEvent.type(screen.getByPlaceholderText('...'), 'intent');
        await userEvent.click(screen.getByText('Generate'));

        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Generate failed:', expect.objectContaining({ message: 'model unavailable' })));
        expect(screen.getAllByText('AI Orchestrator').length).toBeGreaterThan(0);
    });

    test('both back affordances return to the options and clear the prompt', async () => {
        await openAi();
        const backs = screen.getAllByText('Back to Build & Manage Workflow');
        await userEvent.click(backs[1]); // the in-page back link
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
        await userEvent.click(card('Natural Language Orchestration'));
        expect(screen.getByPlaceholderText('...').value).toBe('');

        await userEvent.click(screen.getAllByText('Back to Build & Manage Workflow')[0]); // header back button
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });
});

describe('pdf import', () => {
    const pdf = () => new File(['%PDF-1.4'], 'plan.pdf', { type: 'application/pdf' });
    const rootFileInput = container => container.querySelector('input[type=file][accept=".pdf"]');

    test('uploading a PDF parses it, plans a workflow and previews the result', async () => {
        const { container } = mount();
        await screen.findByText('Build Workflow');

        fireEvent.change(rootFileInput(container), { target: { files: [pdf()] } });

        await waitFor(() => expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/parse-pdf', expect.any(FormData)));
        await waitFor(() => expect(api.post).toHaveBeenCalledWith('/rest/v1/orchestrate/generate-from-preflow', expect.any(Object)));
        expect(await screen.findByTestId('unified-flow')).toBeTruthy();
        expect(flowMode()).toBe('view');
        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/agent-cards');

        // the detail view offers an edit entry and the header returns to the options
        await userEvent.click(screen.getByText('Edit'));
        expect(flowMode()).toBe('edit');
        await userEvent.click(screen.getByText('Back to Build & Manage Workflow'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });

    test('non-PDF selections and empty selections are ignored', async () => {
        const { container } = mount();
        await screen.findByText('Build Workflow');

        fireEvent.change(rootFileInput(container), { target: { files: [] } });
        fireEvent.change(rootFileInput(container), { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } });
        expect(api.post).not.toHaveBeenCalled();
    });

    test('a failed parse is logged with the server error and keeps the welcome view', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = mount({ post: async url => {
            if (url.includes('/parse-pdf')) {
                const failure = new Error('parse failed');
                failure.response = { data: { error: 'PDF has no chapters' } };
                throw failure;
            }
            return ok({});
        } });
        await screen.findByText('Build Workflow');

        fireEvent.change(rootFileInput(container), { target: { files: [pdf()] } });
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Upload failed:', 'PDF has no chapters'));
        expect(screen.getByText('Build Workflow')).toBeTruthy();
    });
});

describe('solution packages', () => {
    const openPackages = async () => {
        const utils = mount();
        await screen.findByText('Build Workflow');
        await userEvent.click(card('SolutionPackage Import'));
        await screen.findByText('pkg-1.pdf');
        return utils;
    };

    test('a package workflow opens in the viewer, edits, and cancels back to the detail view', async () => {
        await openPackages();
        await userEvent.click(screen.getByText('Workflow'));

        expect(api.get).toHaveBeenCalledWith('/rest/v1/orchestrate/workflows/wf-sp');
        expect(await screen.findByTestId('unified-flow')).toBeTruthy();
        expect(flowMode()).toBe('view');

        await userEvent.click(screen.getByText('Edit'));
        expect(flowMode()).toBe('edit');
        await userEvent.click(screen.getByText('cancel-flow'));
        // a backend selection exists, so cancelling lands on the detail view again
        expect(flowMode()).toBe('view');
        expect(screen.getByText('Edit')).toBeTruthy();
    });

    test('the packages view can return to the options', async () => {
        await openPackages();
        await userEvent.click(screen.getByText('Back to Build & Manage Workflow'));
        expect(await screen.findByText('Build Workflow')).toBeTruthy();
    });

    test('importing a PDF from the packages view reports staged progress and opens the result', async () => {
        const { container } = mount({ post: async url => {
            if (url.includes('/parse-pdf')) {
                await new Promise(resolve => setTimeout(resolve, 350));
                return ok({ content: 'parsed plan' });
            }
            if (url.includes('/generate-from-preflow')) return ok({ id: 'wf-gen', name: 'Generated Flow' });
            return ok({});
        } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('SolutionPackage Import'));
        await screen.findByText('pkg-1.pdf');

        const packagesInput = container.querySelectorAll('input[type=file]')[0];
        fireEvent.change(packagesInput, { target: { files: [new File(['%PDF'], 'plan.pdf', { type: 'application/pdf' })] } });

        // the staged loading text and its progress counter are visible while parsing
        expect(await screen.findByText(/Parsing SolutionPackage\.\.\. \d+%/)).toBeTruthy();
        expect(await screen.findByTestId('unified-flow', {}, { timeout: 3000 })).toBeTruthy();
        expect(flowMode()).toBe('view');
    });

    test('a package import that fails late is logged with the server error', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = mount({ post: async url => {
            if (url.includes('/parse-pdf')) {
                const failure = new Error('parse failed');
                failure.response = { data: { error: 'unsupported PDF layout' } };
                throw failure;
            }
            return ok({});
        } });
        await screen.findByText('Build Workflow');
        await userEvent.click(card('SolutionPackage Import'));
        await screen.findByText('pkg-1.pdf');

        fireEvent.change(container.querySelectorAll('input[type=file]')[0], {
            target: { files: [new File(['%PDF'], 'plan.pdf', { type: 'application/pdf' })] },
        });
        await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Upload failed:', 'unsupported PDF layout'));
        expect(screen.getByText('pkg-1.pdf')).toBeTruthy(); // the packages list stays usable
    });
});
