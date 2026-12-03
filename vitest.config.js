// SPDX-License-Identifier: Apache-2.0
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
    plugins: [react()],
    resolve: { alias: {
        '@': path.resolve('portal/src'),
        '@openan/portal-sdk': path.resolve('packages/portal-sdk/src/index.js'),
        '@openan/shared-workflow': path.resolve('packages/shared-workflow/src/index.jsx'),
    } },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.{js,jsx}'],
        setupFiles: ['tests/setup.js'],
        testTimeout: 15000,
        // Line coverage gate over the portal shell, the shared packages, the
        // source plugins and the integrations. Files never loaded by a test
        // count as uncovered; generated bundles, i18n resources, styles and
        // the test tree stay out of the denominator.
        coverage: {
            provider: 'v8',
            all: true,
            include: [
                'portal/src/**/*.{js,jsx}',
                'packages/*/src/**/*.{js,jsx}',
                'plugins/*/src/**/*.{js,jsx}',
                'integrations/**/*.{js,jsx}',
            ],
            exclude: ['integrations/dist-plugin/**', '**/*.json', '**/*.css'],
            reporter: ['html', 'json-summary', 'text'],
            thresholds: { lines: 95 },
        },
    },
});
