// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('../plugins/execution-center/', import.meta.url));
const outDir = await mkdtemp(path.join(tmpdir(), 'execution-standalone-'));
let browser, server, stream;
const progressFixture = {
    name: 'execution-progress-fixture',
    configurePreviewServer(previewServer) {
        previewServer.middlewares.use((request, response, next) => {
            if (!request.url.includes('/rest/v1/orchestrate/execute?')) return next();
            response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
            response.flushHeaders();
            stream = response;
        });
    },
};
try {
    await build({ root, build: { outDir, emptyOutDir: false } });
    server = await preview({ root, configFile: false, plugins: [progressFixture], build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
    browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
    for (const [locale, label] of [['en-US', 'History'], ['zh-CN', '执行记录']]) {
        const page = await browser.newPage({ locale });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/rest/v1/orchestrate/**', route => route.fulfill({
            json: { code: 200, status: 'success', data: [] },
        }));
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
        const records = page.waitForResponse('**/rest/v1/orchestrate/execution-records', { timeout: 10000 });
        await page.getByRole('button', { name: label, exact: true }).click({ timeout: 10000 });
        assert.equal((await records).status(), 200);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('Execution Center standalone passed in English and Chinese');
    const page = await browser.newPage({ locale: 'en-US' });
    page.setDefaultTimeout(10000);
    const template = status => ({
        id: 'progress', name: 'Progress fixture',
        steps: [{ name: 'diagnose', type: 'AllSuccess', next: [],
            subtasks: [{ agent: 'worker', skill: 'check', description: 'Check', status }] }],
    });
    await page.route('**/rest/v1/orchestrate/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith('/execute')) return route.continue();
        const data = url.pathname.endsWith('/retrieve-topn-by-intent')
            ? [{ workflow_id: 'progress', name: 'Progress fixture' }]
            : url.pathname.endsWith('/workflows/progress') ? template('pending') : [];
        return route.fulfill({ json: { code: 200, status: 'success', data } });
    });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/');
    await page.locator('input').first().fill('run');
    await page.getByRole('button', { name: 'Match', exact: true }).first().click();
    const node = page.locator('.react-flow__node[data-id="diagnose"]');
    await node.waitFor();
    await page.locator('.react-flow__edge').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('.react-flow__edge.animated').count(), 0);
    const response = page.waitForResponse(res => res.url().includes('/execute?'));
    await page.getByText('Progress fixture', { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"group")][1]').locator('button').click();
    await response;
    for (const [status, marker] of [['running', '.ring-blue-500'], ['success', '.bg-emerald-500']]) {
        const update = { type: 'psop_update', data: { psop: template(status) } };
        stream.write('data: ' + JSON.stringify(update) + '\n\n');
        await node.locator(marker).first().waitFor();
        const movingEdge = page.locator('.react-flow__edge.animated');
        await page.locator('.react-flow__edge').first().waitFor({ state: 'attached' });
        assert.equal(await movingEdge.count(), status === 'running' ? 1 : 0);
    }
    stream.end('data: {"type":"complete","data":{}}\n\n');
    await node.locator('.ring-blue-500').waitFor({ state: 'detached' });
    await page.close();
    console.log('Execution preview passed: match -> execute -> running -> success over SSE');
} finally {
    if (stream && !stream.writableEnded) stream.end();
    await browser?.close();
    if (server) await new Promise(resolve => server.httpServer.close(resolve));
    await rm(outDir, { recursive: true, force: true });
}

