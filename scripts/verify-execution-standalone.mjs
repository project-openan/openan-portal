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
let browser, server;
try {
    await build({ root, build: { outDir, emptyOutDir: false } });
    server = await preview({ root, configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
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
} finally {
    await browser?.close();
    if (server) await new Promise(resolve => server.httpServer.close(resolve));
    await rm(outDir, { recursive: true, force: true });
}

