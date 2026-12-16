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

// @vitest-environment node
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createServer, preview } from 'vite';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { backendProxy } from '../scripts/backend-proxy.js';
import portalConfig from '../portal/vite.config.js';

let upstream, dev, production, temp, devUrl, previewUrl;
beforeAll(async () => {
    upstream = http.createServer((request, response) => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ path: request.url }));
    });
    await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
    const target = `http://127.0.0.1:${upstream.address().port}`;
    const env = { BACKEND_URL: target, REGISTRY_URL: target, OBSERVATION_URL: target };
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'portal-proxy-test-'));
    await fs.writeFile(path.join(temp, 'index.html'), '<h1>shell</h1>');
    dev = await createServer({ configFile: path.resolve('portal/vite.config.js'), root: path.resolve('portal'),
        server: { port: 0, host: '127.0.0.1', proxy: backendProxy(env) }, optimizeDeps: { noDiscovery: true, include: [] } });
    await dev.listen(); devUrl = `http://127.0.0.1:${dev.httpServer.address().port}`;
    production = await preview({ configFile: path.resolve('portal/vite.config.js'), root: path.resolve('portal'),
        build: { outDir: temp }, preview: { port: 0, host: '127.0.0.1', proxy: backendProxy(env) } });
    previewUrl = `http://127.0.0.1:${production.httpServer.address().port}`;
});
afterAll(async () => {
    await dev?.close();
    if (production) await new Promise(resolve => production.httpServer.close(resolve));
    if (upstream) await new Promise(resolve => upstream.close(resolve));
    if (temp) {
        expect(path.dirname(temp)).toBe(os.tmpdir()); expect(path.basename(temp)).toMatch(/^portal-proxy-test-/);
        await fs.rm(temp, { recursive: true, force: true });
    }
});
test.each([
    ['/api/registry-center/rest/v1/registry-center/agent-cards', '/rest/v1/registry-center/agent-cards'],
    ['/api/registry/rest/v1/registry/agent-cards', '/rest/v1/registry-center/agent-cards'],
    ['/api/registry/rest/v1/registry-center/agent-cards', '/rest/v1/registry-center/agent-cards'],
    ['/api/orchestrate/rest/v1/orchestrate/dispatch?intent=probe', '/rest/v1/orchestrate/dispatch?intent=probe'],
    ['/rest/v1/orchestrate/workflows', '/rest/v1/orchestrate/workflows'],
    ['/api/observe/rest/v1/observe/traces?probe=true', '/rest/v1/observe/traces?probe=true'],
    ['/rest/v1/registry-center/agents/health/stream', '/rest/v1/registry-center/agents/health/stream'],
])('%s routes consistently in dev and preview', async (url, expected) => {
    for (const base of [devUrl, previewUrl]) {
        const response = await fetch(`${base}${url}`);
        expect(response.headers.get('content-type')).toContain('application/json');
        expect(await response.json()).toEqual({ path: expected });
    }
});
test('prefix lookalikes cannot match the backend gateway', () => {
    const keys = Object.keys(backendProxy());
    for (const path of ['/api/registry-other/rest', '/api/orchestrate-evil/rest', '/api/observe-evil/rest', '/api/ontology/health']) {
        expect(keys.some(key => new RegExp(key).test(path))).toBe(false);
    }
});
test('real dev and preview config both use the canonical proxy table', () => {
    const expected = backendProxy();
    for (const table of [portalConfig.server.proxy, portalConfig.preview.proxy]) {
        expect(Object.keys(table)).toEqual(Object.keys(expected));
        for (const key of Object.keys(expected)) {
            expect({ ...table[key], rewrite: undefined }).toEqual({ ...expected[key], rewrite: undefined });
            expect(table[key].rewrite?.toString()).toBe(expected[key].rewrite?.toString());
        }
    }
});
test('observation gateway rejects ingestion writes in dev and preview', async () => {
    for (const base of [devUrl, previewUrl]) {
        const response = await fetch(`${base}/api/observe/rest/v1/observe/live/events/probe`, { method: 'POST', body: '{}' });
        expect(response.status).toBe(404);
    }
});

test.each([
    ['/api/registry-center/rest/v1/registry-center/agent-cards', 'agent-cards'],
    ['/api/registry/rest/v1/registry/agent-cards/manage', 'agent-cards/manage'],
    ['/rest/v1/registry-center/agents/health/stream', 'agents/health/stream'],
])('uses a center session for registry UI requests at %s', async (path, resource) => {
    for (const base of [devUrl, previewUrl]) {
        const headers = { cookie: 'locale=en; session_token=fixture' };
        const response = await fetch(base + path + '?limit=2', { headers });
        expect(await response.json()).toEqual({ path: '/rest/v1/orchestrate/registry/' + resource + '?limit=2' });
        const direct = await fetch(base + path, { headers: { ...headers, authorization: 'Bearer direct' } });
        expect(await direct.json()).toEqual({ path: '/rest/v1/registry-center/' + resource });
    }
});

test('both nginx configurations route sessions without embedding registry credentials', async () => {
    for (const file of ['default.conf.template', 'scripts/openan-portal.nginx.conf']) {
        const config = await fs.readFile(file, 'utf8');
        expect(config).toContain('$cookie_session_token');
        expect(config).toContain('$http_authorization');
        expect(config).toContain('/rest/v1/orchestrate/registry/');
        expect(config).not.toContain('REGISTRY_ACCESS_TOKEN');
    }
});

test('delivery and permission documentation reflects the enabled bundles', async () => {
    const config = JSON.parse(await fs.readFile('portal/bundled-plugins.json', 'utf8'));
    const ids = config.filter(p => p.enabled).map(p => p.id);
    for (const file of ['README.md', 'README_zh.md']) {
        const readme = await fs.readFile(file, 'utf8');
        expect(readme).toContain('portal:admin');
        expect(readme).toContain('**' + ids.length + '**');
        for (const id of ids) expect(readme).toContain(id);
    }
});
