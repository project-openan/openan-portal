// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

/**
 * Behavior tests for the Skill Center mount.
 *
 * The plugin is a thin iframe around the standalone SkillHub SPA: the portal
 * owns the language, passes it as ?lang= on first mount, and forwards later
 * switches with postMessage({ type: 'openan-lang' }). The mount URL can be
 * overridden per environment through window.__OPENAN_SKILLHUB_APP_URL__.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import SkillCenter from '../plugins/skill-center/src/index.jsx';
import i18n, { registerPluginI18n } from '../portal/src/i18n/index.js';
import skillEn from '../plugins/skill-center/src/locales/en.json';
import skillZh from '../plugins/skill-center/src/locales/zh.json';

beforeAll(() => {
    registerPluginI18n('skill-center', { en: skillEn, zh: skillZh });
});

afterEach(async () => {
    cleanup();
    delete window.__OPENAN_SKILLHUB_APP_URL__;
    document.getElementById('skillhub-spin-style')?.remove();
    await i18n.changeLanguage('en');
});
beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en');
});

const frameOf = container => container.querySelector('iframe');

describe('mounting', () => {
    test('mounts the SkillHub SPA with the portal language and overlays a loading state', () => {
        const { container } = render(<SkillCenter />);
        const frame = frameOf(container);
        expect(frame.getAttribute('src')).toBe('/skillhub-app/?lang=en');
        expect(frame.getAttribute('title')).toBe('OpenAN SkillHub');
        expect(screen.getByText('LOADING SKILL CENTER')).toBeTruthy();
    });

    test('the loading overlay disappears once the iframe reports load', async () => {
        const { container } = render(<SkillCenter />);
        expect(screen.queryByText('LOADING SKILL CENTER')).toBeTruthy();

        fireEvent.load(frameOf(container));
        await waitFor(() => expect(screen.queryByText('LOADING SKILL CENTER')).toBeNull());
    });

    test('an environment override replaces the mount URL and appends the language with &', () => {
        window.__OPENAN_SKILLHUB_APP_URL__ = 'https://other-host/skillhub-app/?theme=dark';
        const { container } = render(<SkillCenter />);
        expect(frameOf(container).getAttribute('src')).toBe('https://other-host/skillhub-app/?theme=dark&lang=en');
    });

    test('a non-English portal language mounts the SPA in Chinese', async () => {
        await i18n.changeLanguage('zh');
        const { container } = render(<SkillCenter />);
        expect(frameOf(container).getAttribute('src')).toBe('/skillhub-app/?lang=zh');
    });
});

describe('language forwarding', () => {
    test('a portal language switch is posted to the mounted SPA', async () => {
        const { container } = render(<SkillCenter />);
        const postMessage = vi.spyOn(frameOf(container).contentWindow, 'postMessage');

        await i18n.changeLanguage('zh');
        await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: 'openan-lang', lang: 'zh' }, '*'));

        await i18n.changeLanguage('en');
        await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: 'openan-lang', lang: 'en' }, '*'));
    });

    test('the current language is re-sent after the SPA finishes loading', async () => {
        const { container } = render(<SkillCenter />);
        const postMessage = vi.spyOn(frameOf(container).contentWindow, 'postMessage');

        fireEvent.load(frameOf(container));
        await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: 'openan-lang', lang: 'en' }, '*'));
    });

    test('an unset language falls back to zh when forwarding', async () => {
        const { container } = render(<SkillCenter />);
        const postMessage = vi.spyOn(frameOf(container).contentWindow, 'postMessage');

        i18n.emit('languageChanged', undefined);
        await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: 'openan-lang', lang: 'zh' }, '*'));
    });
});

test('the spinner keyframes are injected once, no matter how often the plugin mounts', () => {
    expect(document.getElementById('skillhub-spin-style')).toBeNull();
    const first = render(<SkillCenter />);
    first.unmount();
    render(<SkillCenter />);

    const tags = document.querySelectorAll('#skillhub-spin-style');
    expect(tags.length).toBe(1);
    expect(tags[0].textContent).toContain('@keyframes skillhub-spin');
});
