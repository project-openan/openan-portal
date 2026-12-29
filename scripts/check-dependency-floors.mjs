// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// SPDX-License-Identifier: Apache-2.0

// Fails when package-lock.json resolves a package below its security floor, so a regenerated lock cannot fall back to a release with
// published advisories. The floors cover the 26-winter security test (openan-portal#90), the Module Federation build-tool advisories
// reported in openan-portal#115 and the axios (GHSA-6746-99mh-37fc, GHSA-26pv-57r2-4g6r) and es-toolkit (GHSA-mc5p-3gj7-h877)
// advisories; raise a floor when a newer advisory is fixed. Usage: node scripts/check-dependency-floors.mjs [package-lock.json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FLOORS = {
    axios: '1.22.0',
    'es-toolkit': '1.53.1',
    'postcss-selector-parser': '6.1.5',
    'js-yaml': '4.3.2',
    'follow-redirects': '1.16.3',
    '@module-federation/vite': '1.26.1',
    '@module-federation/dts-plugin': '2.9.7',
    'adm-zip': '0.6.1',
    undici: '7.30.1',
    ws: '8.23.1',
};

const core = version => String(version).split('+')[0].split('-')[0].split('.').map(n => Number.parseInt(n, 10) || 0);
const pre = version => { const rest = String(version).split('+')[0]; const i = rest.indexOf('-'); return i < 0 ? [] : rest.slice(i + 1).split('.'); };

// semver order of the pre-release part: no pre-release is higher than any pre-release; numbers compare as numbers and sort below words
function comparePre(a, b) {
    if (!a.length || !b.length) return a.length === b.length ? 0 : (a.length ? -1 : 1);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i] === undefined) return -1;
        if (b[i] === undefined) return 1;
        const na = /^\d+$/.test(a[i]);
        const nb = /^\d+$/.test(b[i]);
        if (na && nb && Number(a[i]) !== Number(b[i])) return Number(a[i]) < Number(b[i]) ? -1 : 1;
        if (na !== nb) return na ? -1 : 1;
        if (!na && a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
}

// True when version is the floor or higher by semver, so 1.20.0-beta.1 is below 1.20.0 but 1.21.0-beta.1 is above it.
export function atLeast(version, floor) {
    const a = core(version);
    const b = core(floor);
    for (let i = 0; i < 3; i++) {
        if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
    }
    return comparePre(pre(version), pre(floor)) >= 0;
}

// Every copy counts: node_modules/<name> and the nested node_modules/**/<name>. Returns the problems, empty when all is fine.
export function checkFloors(lock, floors = FLOORS) {
    const problems = [];
    const found = new Set();
    const noVersion = new Set();
    for (const [location, entry] of Object.entries(lock.packages ?? {})) {
        const match = location.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/);
        if (!match || !(match[1] in floors)) continue;
        if (!entry.version) { noVersion.add(match[1]); continue; }
        found.add(match[1]);
        if (!atLeast(entry.version, floors[match[1]])) problems.push(`${location} is ${entry.version}, below the floor ${floors[match[1]]}`);
    }
    for (const name of Object.keys(floors)) {
        if (found.has(name)) continue;
        problems.push(noVersion.has(name)
            ? `${name} is in the lock file without a version (a link or workspace entry), so its floor cannot be checked`
            : `${name} is not in the lock file; if the dependency was removed on purpose, remove it from FLOORS in scripts/check-dependency-floors.mjs`);
    }
    return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const file = process.argv[2] ?? 'package-lock.json';
    const lock = JSON.parse(readFileSync(file, 'utf8'));
    const problems = checkFloors(lock);
    if (problems.length) {
        console.error(`Dependency floors not met in ${file}:\n  ${problems.join('\n  ')}`);
        process.exit(1);
    }
    console.log(`Dependency floors met in ${file}: ${Object.entries(FLOORS).map(([n, v]) => `${n} >= ${v}`).join(', ')}`);
}
