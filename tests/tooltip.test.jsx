// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../portal/src/i18n/index.js';
import Tooltip from '../portal/src/components/common/tooltip_component/index.jsx';

afterEach(cleanup);

const portalRoot = () => document.querySelector('div.pointer-events-none');

test('the trigger content renders and no tooltip is visible before hovering', () => {
    render(<Tooltip content={<span>tooltip body</span>}><button>trigger</button></Tooltip>);
    expect(screen.getByText('trigger')).toBeTruthy();
    expect(screen.queryByText('tooltip body')).toBeNull();
    expect(portalRoot()).toBeNull();
});

test('hovering opens the portal tooltip and leaving closes it', async () => {
    const user = userEvent.setup();
    render(<Tooltip content={<span>tooltip body</span>}><button>trigger</button></Tooltip>);
    await user.hover(screen.getByText('trigger'));
    await waitFor(() => expect(screen.getByText('tooltip body')).toBeTruthy());
    await user.unhover(screen.getByText('trigger'));
    await waitFor(() => expect(screen.queryByText('tooltip body')).toBeNull());
});

describe.each([
    // jsdom rects are all zero, so the documented side-offset contract gives
    // exact coordinates: right = rect.right + offset (25px), left = -25px,
    // top = -25px above the trigger, bottom = 25px below it.
    ['right', { left: '25px', translate: '' }],
    ['left', { left: '-25px', translate: 'translateX(-100%)' }],
    ['top', { top: '-25px', translate: 'translateX(-50%)' }],
    ['bottom', { top: '25px', translate: 'translateX(-50%)' }],
])('side=%s', (side, { left, top, translate }) => {
    test(`offsets the portal ${side} of the trigger by the configured distance`, async () => {
        const user = userEvent.setup();
        render(<Tooltip side={side} sideOffset={25} content={<span>side probe</span>}>
            <button>trigger</button>
        </Tooltip>);
        await user.hover(screen.getByText('trigger'));
        await waitFor(() => expect(screen.getByText('side probe')).toBeTruthy());
        const root = portalRoot();
        expect(root).toBeTruthy();
        if (left) expect(root.style.left).toBe(left);
        if (top) expect(root.style.top).toBe(top);
        expect(root.style.transform).toContain(translate);
    });
});
