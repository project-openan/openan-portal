// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { atLeast, checkFloors, FLOORS } from '../scripts/check-dependency-floors.mjs';

const lockWith = packages => ({ packages: Object.fromEntries(Object.entries(packages).map(([name, version]) => [name, { version }])) });
const FIXED = Object.fromEntries(Object.entries(FLOORS).map(([name, version]) => [`node_modules/${name}`, version]));

test('compares versions by number, not by text', () => {
    expect(atLeast('1.20.0', '1.20.0')).toBe(true);
    expect(atLeast('1.21.1', '1.20.0')).toBe(true);
    expect(atLeast('1.9.0', '1.20.0')).toBe(false);
    expect(atLeast('4.3.1', '4.3.2')).toBe(false);
    expect(atLeast('5.0.0', '4.3.2')).toBe(true);
    expect(atLeast('1.20.0+build.5', '1.20.0')).toBe(true);
});

test('a pre-release is below its release but above a lower floor', () => {
    expect(atLeast('1.20.0-beta.1', '1.20.0')).toBe(false);
    expect(atLeast('1.16.3-rc.1', '1.16.3')).toBe(false);
    expect(atLeast('1.21.0-beta.1', '1.20.0')).toBe(true);
    expect(atLeast('1.20.1-0', '1.20.0')).toBe(true);
    expect(atLeast('1.20.0', '1.20.0-beta.1')).toBe(true);
    expect(atLeast('1.20.0-beta.2', '1.20.0-beta.1')).toBe(true);
    expect(atLeast('1.20.0-beta.1', '1.20.0-beta.2')).toBe(false);
    expect(atLeast('1.20.0-beta.10', '1.20.0-beta.9')).toBe(true);
    expect(atLeast('1.20.0-beta', '1.20.0-1')).toBe(true);
    expect(atLeast('1.20.0-beta', '1.20.0-beta.1')).toBe(false);
});

test('a lock at or above every floor passes', () => {
    expect(checkFloors(lockWith(FIXED))).toEqual([]);
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/axios': '1.30.2' }))).toEqual([]);
});

test('a package that fell back below its floor is reported with its location', () => {
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/follow-redirects': '1.16.0' })))
        .toEqual(['node_modules/follow-redirects is 1.16.0, below the floor 1.16.3']);
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/axios': '1.19.0' }))).toHaveLength(1);
});

test('a nested old copy counts too', () => {
    const problems = checkFloors(lockWith({ ...FIXED, 'node_modules/some-tool/node_modules/js-yaml': '4.1.1' }));
    expect(problems).toEqual(['node_modules/some-tool/node_modules/js-yaml is 4.1.1, below the floor 4.3.2']);
});

test('a pre-release of the floor in the lock is reported', () => {
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/axios': '1.22.0-beta.1' })))
        .toEqual(['node_modules/axios is 1.22.0-beta.1, below the floor 1.22.0']);
});

test('axios 1.21 and es-toolkit before 1.53.1 still have advisories and are reported', () => {
    // GHSA-26pv-57r2-4g6r (axios allowAbsoluteUrls bypass) is fixed in 1.22.0; GHSA-mc5p-3gj7-h877 (es-toolkit compat template) in 1.53.1
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/axios': '1.21.0' })))
        .toEqual(['node_modules/axios is 1.21.0, below the floor 1.22.0']);
    expect(checkFloors(lockWith({ ...FIXED, 'node_modules/recharts/node_modules/es-toolkit': '1.52.0' })))
        .toEqual(['node_modules/recharts/node_modules/es-toolkit is 1.52.0, below the floor 1.53.1']);
});

test('a package missing from the lock is reported with where to change the floors', () => {
    const partial = { ...FIXED };
    delete partial['node_modules/js-yaml'];
    delete partial['node_modules/follow-redirects'];
    const problems = checkFloors(lockWith(partial));
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^js-yaml is not in the lock file; .*FLOORS in scripts\/check-dependency-floors\.mjs$/);
    expect(problems[1]).toMatch(/^follow-redirects is not in the lock file/);
});

test('a link entry without a version is told apart from a missing package', () => {
    const lock = { packages: { ...lockWith(FIXED).packages, 'node_modules/axios': { link: true, resolved: 'packages/axios' } } };
    expect(checkFloors(lock)).toEqual(['axios is in the lock file without a version (a link or workspace entry), so its floor cannot be checked']);
});

test('the lock file of this repository meets the floors', () => {
    const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
    expect(checkFloors(lock, FLOORS)).toEqual([]);
});

test.each([
    ['@module-federation/vite', '1.21.5'],
    ['@module-federation/dts-plugin', '2.9.0'],
    ['adm-zip', '0.6.0'],
    ['undici', '7.29.0'],
    ['ws', '8.21.0'],
])('rejects the previously audited copy of %s even under a plugin', (name, version) => {
    const location = 'plugins/example/node_modules/' + name;
    const lock = lockWith({ ...FIXED, [location]: version });
    expect(checkFloors(lock)).toEqual([expect.stringContaining(location)]);
});
