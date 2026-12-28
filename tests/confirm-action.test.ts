// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import ConfirmAction from '../src/lib/components/ConfirmAction.svelte';

afterEach(cleanup);

it('requires confirmation and submits the intended record', async () => {
  render(ConfirmAction, {
    action: '/?/deleteTag',
    fields: { id: 12 },
    label: 'Delete',
    title: 'Delete tag?',
    description: 'This removes the tag from associated polishes.',
    confirmLabel: 'Delete Tag'
  });
  await fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  const dialog = await screen.findByRole('alertdialog');
  const form = within(dialog).getByRole('button', { name: 'Delete Tag' }).closest('form');
  expect(form?.getAttribute('action')).toBe('/?/deleteTag');
  expect(form && new FormData(form).get('id')).toBe('12');
  await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
