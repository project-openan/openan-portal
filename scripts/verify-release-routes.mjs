// SPDX-License-Identifier: Apache-2.0
// Verify the complete six-plugin release: serve portal/dist over HTTP, check
// every enabled plugin's manifest, routes and asset hashes, and check that each
// declared route serves the Portal shell. This complements the browser
// regression (which uses two controlled adapter fixtures) and the live FIT.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(process.argv[2] || path.join(workspace, 'portal/dist'));
const expectedPlugins = [
    'registry-center', 'orchestration-center', 'observation-center',
    'virtual-showroom', 'an-ontology', 'scenario-showcase',
];
const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
const expectedRoutes = {
    'orchestration-center': ['/orchestration', '/orchestration-builder'],
    'observation-center': ['/observation', '/observation/third-party'],
    'an-ontology': ['/an-ontology'],
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function exists(file) {
    try { await fs.access(file); return true; } catch { return false; }
}

async function serve() {
    const server = http.createServer(async (request, response) => {
        try {
            const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
            const relative = pathname.replace(/^\/+/, '');
            const target = path.resolve(dist, relative);
            assert(target === dist || target.startsWith(dist + path.sep), 'path traversal');
            const fileRequest = pathname.startsWith('/assets/') || pathname.startsWith('/plugins/')
                || pathname === '/favicon.ico' || path.extname(pathname) !== '';
            const file = (relative === '' || !(await exists(target))) && !fileRequest
                ? path.join(dist, 'index.html') : target;
            if (!(await exists(file)) || !(await fs.stat(file)).isFile()) {
                response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                response.end('Not found');
                return;
            }
            const body = await fs.readFile(file);
            const headers = {
                'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
                'Content-Length': body.length,
            };
            if (pathname.startsWith('/plugins/') || pathname === '/') headers['Cache-Control'] = 'no-cache';
            response.writeHead(200, headers);
            response.end(body);
        } catch (error) {
            response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            response.end(String(error?.message || error));
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function fetchOk(base, pathname, expectedType) {
    const response = await fetch(base + pathname);
    assert.equal(response.status, 200, `${pathname} returned HTTP ${response.status}`);
    if (expectedType) {
        const type = response.headers.get('content-type') || '';
        assert(type.includes(expectedType), `${pathname} has wrong Content-Type: ${type}`);
    }
    return { response, bytes: Buffer.from(await response.arrayBuffer()) };
}

const bundleConfig = JSON.parse(await fs.readFile(path.join(workspace, 'portal/bundled-plugins.json'), 'utf8'));
const inventory = JSON.parse(await fs.readFile(path.join(dist, 'plugins.release.json'), 'utf8'));
const enabled = (await fs.readFile(path.join(dist, 'plugins.enabled'), 'utf8')).split('\n').filter(Boolean);
assert.deepEqual(enabled, inventory.map(record => record.id), 'plugins.enabled does not match the release inventory');
for (const id of expectedPlugins) assert(enabled.includes(id), `release is missing required plugin ${id}`);
const enabledConfig = new Map(bundleConfig.filter(item => item.enabled !== false).map(item => [item.id, item]));
const { server, base } = await serve();
const routes = new Set();
try {
    const index = await fetchOk(base, '/', 'text/html');
    const html = index.bytes.toString('utf8');
    const referenced = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+|\/favicon\.ico)"/g)].map(match => match[1]);
    assert(referenced.some(name => /^\/assets\/index-.*\.js$/.test(name)), 'index.html has no Portal entry point');
    for (const name of referenced) {
        const asset = await fetchOk(base, name);
        assert(asset.bytes.length > 0, `empty site asset: ${name}`);
    }

    for (const record of inventory) {
        const id = record.id;
        const manifestPath = `/plugins/${id}/plugin.manifest.json`;
        const { response, bytes } = await fetchOk(base, manifestPath, 'json');
        assert((response.headers.get('cache-control') || '').includes('no-cache'), `${manifestPath} is not no-cache`);
        const manifest = JSON.parse(bytes.toString('utf8'));
        assert.equal(manifest.id, id, `${id}: manifest id mismatch`);
        assert.equal(manifest.version, record.version, `${id}: manifest version does not match inventory`);
        assert(Array.isArray(manifest.routes) && manifest.routes.length > 0, `${id}: no routes`);
        const config = enabledConfig.get(id);
        assert(config, `${id}: not enabled in portal/bundled-plugins.json`);
        for (const route of config.requiredRoutes || []) {
            assert(manifest.routes.some(item => item.path === route), `${id}: artifact is missing required route ${route}`);
        }
        for (const route of expectedRoutes[id] || []) {
            assert(manifest.routes.some(item => item.path === route), `${id}: expected route ${route} is missing`);
        }
        for (const route of manifest.routes) {
            assert(!routes.has(route.path), `duplicate plugin route: ${route.path}`);
            routes.add(route.path);
            const page = await fetchOk(base, route.path, 'text/html');
            assert(page.bytes.toString('utf8').includes('/assets/index-'), `${route.path} did not serve the Portal shell`);
        }
        for (const [name, digest] of Object.entries(record.sha256)) {
            const assetPath = `/plugins/${id}/${name}`;
            const expected = name.endsWith('.js') ? 'javascript' : name.endsWith('.css') ? 'text/css'
                : name.endsWith('.json') ? 'json' : undefined;
            const asset = await fetchOk(base, assetPath, expected);
            assert.equal(sha256(asset.bytes), digest, `${assetPath}: SHA-256 mismatch`);
            assert((asset.response.headers.get('cache-control') || '').includes('no-cache'), `${assetPath} is not no-cache`);
            if (name === manifest.entry || name === 'index.js') {
                assert(asset.bytes.toString('utf8').includes(`__OPENAN_PLUGIN__${id.replaceAll('-', '_')}`),
                    `${assetPath}: missing UMD global`);
            }
        }
        if (id === 'an-ontology') {
            assert(manifest.routes.some(route => route.path === '/an-ontology' && route.keepMounted === true),
                'an-ontology must keep its mounted editor');
            assert(manifest.routes.every(route => route.path !== '/ontology'), 'an-ontology must not expose /ontology');
            const configAsset = await fetchOk(base, '/plugins/an-ontology/config.json', 'json');
            assert('appUrl' in JSON.parse(configAsset.bytes.toString('utf8')), 'an-ontology config.json has no appUrl');
            const entry = await fetchOk(base, '/plugins/an-ontology/index.js', 'javascript');
            assert(entry.bytes.toString('utf8').includes('config.json'), 'an-ontology does not read config.json');
        }
        if (id === 'observation-center') {
            if (manifest.routes.some(route => route.path === '/observation/third-party')) {
                const file = 'mock-collab-tasks.json';
                assert(record.sha256[file], 'observation task data missing from inventory');
                const data = await fetchOk(base, '/plugins/observation-center/' + file, 'json');
                const { tasks } = JSON.parse(data.bytes.toString('utf8'));
                assert(Array.isArray(tasks) && tasks.length > 0 && tasks.every(task => task.taskId && task.title),
                    'observation task data must include a task ID and title');
            }
            assert(manifest.routes.some(route => route.path === '/observation/third-party'
                && route.componentExport === 'ThirdPartyObservability'),
            'observation-center must expose the ThirdPartyObservability route');
        }
    }
    console.log(`Release routes and HTTP assets passed: ${enabled.length} plugins, ${routes.size} routes, ${inventory.reduce((count, item) => count + Object.keys(item.sha256).length, 0)} assets`);
} finally {
    await new Promise(resolve => server.close(resolve));
}
