// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0
import { afterAll, beforeAll, expect, test } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPluginArtifactServer } from '../scripts/plugin-artifact-server.mjs';

let temp;
let server;
let baseUrl;

beforeAll(async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'portal-artifact-server-'));
    await fs.mkdir(path.join(temp, 'sample-plugin', 'dist-bundle'), { recursive: true });
    await fs.writeFile(
        path.join(temp, 'sample-plugin', 'dist-bundle', 'index.js'),
        'window.__OPENAN_PLUGIN__sample_plugin = { default: {} };'
    );
    server = createPluginArtifactServer(temp);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await fs.rm(temp, { recursive: true, force: true });
});

test('serves a plugin dist-bundle with CORS and JavaScript content type', async () => {
    const response = await fetch(`${baseUrl}/plugins/sample-plugin/index.js`);
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('content-type')).toContain('application/javascript');
    expect(await response.text()).toContain('__OPENAN_PLUGIN__sample_plugin');
});

test('rejects unknown plugins, non-bundle files and escaped paths', async () => {
    for (const pathname of [
        '/plugins/unknown-plugin/index.js',
        '/plugins/sample-plugin/plugin.manifest.json',
        '/plugins/../package.json',
        '/plugins/sample-plugin/%2e%2e/%2e%2e/package.json',
    ]) {
        const response = await fetch(baseUrl + pathname);
        expect(response.status, pathname).toBe(404);
    }
});
