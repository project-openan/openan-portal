// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { loadRemotePlugin } from '../portal/src/remote-loader.js';

/**
 * The dev-mode remote loader fetches plugin modules over http. In the test
 * environment no dev server exists, so every attempt fails inside the loader's
 * own try/catch — which is exactly the boundary under test: the failure is
 * wrapped into a descriptive error carrying the entry id and the resolved
 * dev-server base URL (port map: registry 5100, orchestration 5101,
 * execution 5102, anything else falls back to 5100).
 */
describe.each([
    ['registry-center', 'http://localhost:5100'],
    ['orchestration-center', 'http://localhost:5101'],
    ['execution-center', 'http://localhost:5102'],
    ['unknown-plugin', 'http://localhost:5100'],
])('loadRemotePlugin("%s")', (id, baseUrl) => {
    test(`fails with the entry id and dev-server base ${baseUrl}`, async () => {
        await expect(loadRemotePlugin({ id })).rejects.toThrow(
            `Failed to load remote plugin "${id}" from ${baseUrl}`,
        );
    });
});
