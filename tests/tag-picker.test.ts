// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import TagPicker from '../src/lib/components/TagPicker.svelte';

afterEach(cleanup);

describe('tag picker', () => {
  it('selects an existing tag and excludes it from later suggestions', async () => {
    render(TagPicker, { category: 'color', options: ['red', 'green'], selected: [] });
    const input = screen.getByRole('combobox');
    await fireEvent.focus(input);
    await fireEvent.input(input, { target: { value: 'RED' } });
    await fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByRole('button', { name: 'Remove red' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'red' })).toBeNull();
    expect(document.querySelector<HTMLInputElement>('input[name="color"]')?.value).toBe('red');
  });

  it('creates a new tag with Tab without trapping keyboard focus', async () => {
    render(TagPicker, { category: 'finish', options: ['glossy'], selected: [] });
    const input = screen.getByRole('combobox');
    await fireEvent.focus(input);
    await fireEvent.input(input, { target: { value: 'velvet' } });
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await fireEvent(input, tab);

    expect(tab.defaultPrevented).toBe(false);
    expect(screen.getByRole('button', { name: 'Remove velvet' })).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('input[name="finish"]')?.value).toBe('velvet');
  });

  it('removes the last chip with Backspace on an empty input', async () => {
    render(TagPicker, { category: 'effect', options: ['shimmer'], selected: ['shimmer'] });
    await fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Backspace' });
    expect(screen.queryByRole('button', { name: 'Remove shimmer' })).toBeNull();
  });
});
