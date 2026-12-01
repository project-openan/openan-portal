// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import axios from 'axios';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import api, {
    getBaseUrl,
    shouldDefaultToGateway,
    authCheck,
    login,
    logout,
    getAgentCards,
    getWorkflow,
    getWorkflowById,
    delWorkflowById,
    createWorkflow,
    getTemplates,
    importTemplate,
    parsePdf,
    handlePlan,
    generateWorkflowFromIntent,
    matchWorkflowsTopN,
    getStartProcessStreamUrl,
    getDispatchStreamUrl,
    getExecutionRecords,
    getExecutionRecord,
    deleteExecutionRecord,
    getDisabledPlugins,
    setDisabledPlugins,
} from '../portal/src/service/api.js';

/**
 * Business endpoint contracts for the shared orchestration API, asserted
 * through the real axios interceptor with an adapter mock (same technique as
 * api-auth.test.js): URL, method, payload and envelope unwrapping.
 */
const ORCHESTRATE = '/api/orchestrate/rest/v1/orchestrate';
const ENVELOPE = (data) => ({ code: 200, status: 'success', data });

let seen;
const adapter = (config) => {
    seen.push({ url: axios.getUri(config), method: config.method, body: config.data });
    return Promise.resolve({ data: ENVELOPE({ ok: true }), status: 200, headers: {}, config });
};

beforeEach(() => {
    localStorage.clear();
    seen = [];
    api.defaults.adapter = adapter;
});
afterEach(() => { api.defaults.adapter = undefined; });

describe('base URL resolution', () => {
    test('the gateway is the default when nothing is configured', async () => {
        expect(shouldDefaultToGateway()).toBe(true);
        expect(getBaseUrl()).toBe('/api/orchestrate');
        await authCheck();
        expect(seen[0].url).toBe(`${ORCHESTRATE}/auth/check`);
    });

    test('an ip:port server config overrides the gateway (http pages talk plain http)', () => {
        localStorage.setItem('server_config', JSON.stringify({ mode: 'ip', ip: '10.0.0.8', port: '6001' }));
        expect(getBaseUrl()).toBe('http://10.0.0.8:6001');
        localStorage.setItem('server_config', JSON.stringify({ mode: 'ip' }));
        expect(getBaseUrl()).toBe('http://127.0.0.1:5001');
    });

    test('a configured nginx url is used and trailing slashes are trimmed', () => {
        localStorage.setItem('server_config', JSON.stringify({ nginxUrl: '/custom/gw/' }));
        expect(getBaseUrl()).toBe('/custom/gw');
        localStorage.setItem('server_config', JSON.stringify({ gatewayUrl: '/gw2/gw' }));
        expect(getBaseUrl()).toBe('/gw2/gw');
        localStorage.setItem('server_config', JSON.stringify({ nginxUrl: '', gatewayUrl: '' }));
        expect(getBaseUrl()).toBe('/api/orchestrate');
    });

    test('malformed saved config falls back to direct ip:port access', () => {
        localStorage.setItem('server_config', '{broken json');
        expect(getBaseUrl()).toBe('http://127.0.0.1:5001');
    });
});

describe('workflow business endpoints', () => {
    test.each([
        ['getAgentCards', getAgentCards, `${ORCHESTRATE}/agent-cards`, 'get'],
        ['getWorkflow', getWorkflow, `${ORCHESTRATE}/workflows`, 'get'],
        ['getTemplates', getTemplates, `${ORCHESTRATE}/templates`, 'get'],
        ['importTemplate', () => importTemplate('tpl-1'), `${ORCHESTRATE}/templates/tpl-1/import`, 'post'],
        ['getExecutionRecords', getExecutionRecords, `${ORCHESTRATE}/execution-records`, 'get'],
        ['getDisabledPlugins', getDisabledPlugins, `${ORCHESTRATE}/auth/plugins`, 'get'],
    ])('%s hits %s', async (name, fn, url, method) => {
        await fn();
        expect(seen[0].url).toBe(url);
        expect(seen[0].method).toBe(method);
    });

    // ids are interpolated verbatim into the path (documented contract: the
    // backend treats the raw segment as the workflow id)
    test.each([
        ['getWorkflowById', () => getWorkflowById('wf 7'), `${ORCHESTRATE}/workflows/wf 7`, 'get'],
        ['delWorkflowById', () => delWorkflowById('wf 7'), `${ORCHESTRATE}/workflows/wf 7`, 'delete'],
        ['getExecutionRecord', () => getExecutionRecord('run 1'), `${ORCHESTRATE}/execution-records/run 1`, 'get'],
        ['deleteExecutionRecord', () => deleteExecutionRecord('run 1'), `${ORCHESTRATE}/execution-records/run 1`, 'delete'],
    ])('%s hits the id path as-is', async (name, fn, url, method) => {
        await fn();
        expect(seen[0].url).toBe(url);
        expect(seen[0].method).toBe(method);
    });

    test('createWorkflow wraps the payload in a psop envelope', async () => {
        await createWorkflow({ name: 'Demo' });
        expect(seen[0].url).toBe(`${ORCHESTRATE}/workflows`);
        expect(JSON.parse(seen[0].body)).toEqual({ psop: { name: 'Demo' } });
    });

    test('setDisabledPlugins sends the ids under the backend field name', async () => {
        await setDisabledPlugins(['a', 'b']);
        expect(seen[0].url).toBe(`${ORCHESTRATE}/auth/plugins`);
        expect(seen[0].method).toBe('put');
        expect(JSON.parse(seen[0].body)).toEqual({ disabled_plugins: ['a', 'b'] });
    });

    test('login posts credentials and returns the envelope data', async () => {
        const result = await login('operator', 'secret');
        expect(seen[0].url).toBe(`${ORCHESTRATE}/auth/login`);
        expect(JSON.parse(seen[0].body)).toEqual({ username: 'operator', password: 'secret' });
        expect(result).toEqual({ ok: true });
    });

    test('logout posts the logout endpoint without a body', async () => {
        await logout();
        expect(seen[0].url).toBe(`${ORCHESTRATE}/auth/logout`);
        expect(seen[0].method).toBe('post');
    });
});

describe('AI endpoints unwrap the {status,data} envelope', () => {
    test('parsePdf uploads multipart form data and unwraps the payload', async () => {
        const file = new File(['pdf-bytes'], 'case.pdf', { type: 'application/pdf' });
        const result = await parsePdf(file);
        expect(seen[0].url).toBe(`${ORCHESTRATE}/parse-pdf`);
        expect(seen[0].body).toBeInstanceOf(FormData);
        expect(seen[0].body.get('file')).toBe(file);
        expect(result).toEqual({ ok: true });
    });

    test('handlePlan posts preflow and agent cards', async () => {
        await handlePlan({ steps: [] }, [{ name: 'a1' }]);
        expect(seen[0].url).toBe(`${ORCHESTRATE}/generate-from-preflow`);
        expect(JSON.parse(seen[0].body)).toEqual({ preflow: { steps: [] }, agent_cards: [{ name: 'a1' }] });
    });

    test('generateWorkflowFromIntent defaults the workflow name and falls back to the raw body', async () => {
        await generateWorkflowFromIntent('restart the link');
        expect(JSON.parse(seen[0].body)).toEqual({ user_intent: 'restart the link', workflow_name: 'Generated Workflow' });
        // envelope data null → the whole body is returned instead
        api.defaults.adapter = (config) => { seen.push({ url: axios.getUri(config), method: config.method, body: config.data }); return Promise.resolve({ data: { status: 'success', data: null }, status: 200, headers: {}, config }); };
        const body = await generateWorkflowFromIntent('x');
        expect(body).toEqual({ status: 'success', data: null });
    });

    test('an error envelope throws with the backend message', async () => {
        api.defaults.adapter = (config) => { seen.push({ url: axios.getUri(config), method: config.method, body: config.data }); return Promise.resolve({
            data: { status: 'error', message: 'intent too short' }, status: 200, headers: {}, config,
        }); };
        await expect(handlePlan({}, [])).rejects.toThrow('intent too short');
    });

    test('matchWorkflowsTopN maps list results to the portal card shape', async () => {
        api.defaults.adapter = (config) => { seen.push({ url: axios.getUri(config), method: config.method, body: config.data }); return Promise.resolve({
            data: ENVELOPE([{ workflow_id: 'wf1', name: 'One', description: 'first', score: 0.9 },
                { workflow_id: 'wf2', name: 'Two' }]),
            status: 200, headers: {}, config,
        }); };
        const cards = await matchWorkflowsTopN('link down', 5);
        expect(seen[0].url).toBe(`${ORCHESTRATE}/retrieve-topn-by-intent`);
        expect(JSON.parse(seen[0].body)).toEqual({ user_intent: 'link down', top_n: 5 });
        expect(cards).toEqual([
            { workflow_id: 'wf1', name: 'One', description: 'first', tags: [], score: 0.9 },
            { workflow_id: 'wf2', name: 'Two', description: undefined, tags: [], score: undefined },
        ]);
    });

    test('matchWorkflowsTopN wraps a single object and returns nothing without data', async () => {
        api.defaults.adapter = (config) => { seen.push({ url: axios.getUri(config), method: config.method, body: config.data }); return Promise.resolve({
            data: ENVELOPE({ workflow_id: 'solo', name: 'Solo' }), status: 200, headers: {}, config,
        }); };
        const single = await matchWorkflowsTopN('x');
        expect(single).toHaveLength(1);
        expect(single[0].workflow_id).toBe('solo');
        api.defaults.adapter = (config) => { seen.push({ url: axios.getUri(config), method: config.method, body: config.data }); return Promise.resolve({
            data: ENVELOPE(null), status: 200, headers: {}, config,
        }); };
        await expect(matchWorkflowsTopN('x')).resolves.toEqual([]);
    });
});

describe('SSE stream URL builders', () => {
    test('getStartProcessStreamUrl appends only the provided params, URL-encoded', () => {
        expect(getStartProcessStreamUrl('wf 1')).toBe(`${ORCHESTRATE}/execute?psop_id=wf 1`);
        expect(getStartProcessStreamUrl('wf 1', 'link down', 'zh', 'agent one')).toBe(
            `${ORCHESTRATE}/execute?psop_id=wf 1&user_intent=link%20down&lang=zh&target_agent=agent%20one`);
    });

    test('getDispatchStreamUrl always carries intent and agent name', () => {
        expect(getDispatchStreamUrl('diagnose x', 'agent 1')).toBe(
            `${ORCHESTRATE}/dispatch?intent=diagnose%20x&agent_name=agent%201`);
        expect(getDispatchStreamUrl('diagnose x', 'agent 1', 'en')).toBe(
            `${ORCHESTRATE}/dispatch?intent=diagnose%20x&agent_name=agent%201&lang=en`);
    });
});
