// Copyright (c) 2026 Huawei Technologies Co., Ltd.
// All Rights Reserved.
//
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import KVEditor from '../packages/shared-workflow/src/kv_editor/index.jsx';
import '../portal/src/i18n/index.js';

afterEach(cleanup);

// The editor is controlled: changes flow through onChange and the owner is
// expected to feed the new value back. This harness plays that owner role.
const Harness = ({ initial, onChange }) => {
    const [data, setData] = useState(initial);
    return <KVEditor title="Runtime Parameters" data={data} onChange={(d) => { setData(d); onChange(d); }} />;
};

const editor = (data = {}, onChange = vi.fn()) =>
    ({ renderResult: render(<Harness initial={data} onChange={onChange} />), onChange });

test('renders the title and an empty-state hint when there are no entries', () => {
    editor();
    expect(screen.getByText('Runtime Parameters')).toBeTruthy();
    expect(screen.getByText('No parameters defined')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
});

test('renders one key/value row per entry with the value stringified', () => {
    editor({ retries: 3, options: { deep: true }, note: null });
    const inputs = screen.getAllByRole('textbox');
    expect(inputs).toHaveLength(6); // 3 rows × (key + value)
    expect(inputs[1].value).toBe('3');
    expect(inputs[3].value).toBe('{"deep":true}');
    // null renders as an empty input, not "null"
    expect(inputs[5].value).toBe('');
    expect(screen.queryByText('No parameters defined')).toBeNull();
});

test('the add button appends an empty entry and reports it through onChange', async () => {
    const user = userEvent.setup();
    const { onChange } = editor();
    await user.click(screen.getByRole('button'));
    expect(onChange).toHaveBeenCalledWith({ '': '' });
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
});

describe('value and key edits', () => {
    test('renaming a key moves the value to the new key', () => {
        const { onChange } = editor({ host: 'localhost' });
        const [keyInput] = screen.getAllByRole('textbox');
        fireEvent.change(keyInput, { target: { value: 'address' } });
        expect(onChange).toHaveBeenLastCalledWith({ address: 'localhost' });
    });

    test('typing a JSON object into the value field is parsed back into an object', () => {
        const { onChange } = editor({ payload: '{"a":1}' });
        const valueInput = screen.getAllByRole('textbox')[1];
        fireEvent.change(valueInput, { target: { value: '{"b":2}' } });
        expect(onChange).toHaveBeenLastCalledWith({ payload: { b: 2 } });
    });

    test('broken JSON stays a plain string', () => {
        const { onChange } = editor({ payload: '{}' });
        const valueInput = screen.getAllByRole('textbox')[1];
        fireEvent.change(valueInput, { target: { value: '{oops' } });
        expect(onChange).toHaveBeenLastCalledWith({ payload: '{oops' });
    });

    test('object-looking text that fails to parse stays a plain string', () => {
        const { onChange } = editor({ payload: '{}' });
        const valueInput = screen.getAllByRole('textbox')[1];
        fireEvent.change(valueInput, { target: { value: '{not: valid json}' } });
        expect(onChange).toHaveBeenLastCalledWith({ payload: '{not: valid json}' });
    });

    test('a plain scalar value is kept as a string', async () => {
        const user = userEvent.setup();
        const { onChange } = editor({ region: 'cn-north' });
        const valueInput = screen.getAllByRole('textbox')[1];
        await user.type(valueInput, '-1');
        expect(onChange).toHaveBeenLastCalledWith({ region: 'cn-north-1' });
    });
});

test('a value that cannot be stringified degrades to String() output', () => {
    const circular = {};
    circular.self = circular;
    editor({ weird: circular });
    const valueInput = screen.getAllByRole('textbox')[1];
    expect(valueInput.value).toBe('[object Object]');
});

test('the remove button drops the entry without touching the others', async () => {
    const user = userEvent.setup();
    const { onChange } = editor({ keep: 1, drop: 2 });
    const removeButtons = screen.getAllByTitle('Delete');
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[1]);
    expect(onChange).toHaveBeenCalledWith({ keep: 1 });
});
