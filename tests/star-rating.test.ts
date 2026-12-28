// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import StarRating from '../src/lib/components/StarRating.svelte';

vi.mock('$app/navigation', () => ({ invalidateAll: vi.fn().mockResolvedValue(undefined) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('star rating', () => {
  it('saves a half-star keyboard increment for the selected polish', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);
    render(StarRating, { polishId: 7, value: 3.5, label: 'Your rating' });
    await fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowUp' });

    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('/?/saveRating');
    expect(options.body.get('polishId')).toBe('7');
    expect(options.body.get('value')).toBe('4');
  });

  it('shows an error when saving fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    render(StarRating, { polishId: 7, value: 3.5, label: 'Your rating' });
    await fireEvent.keyDown(screen.getByRole('slider'), { key: 'Delete' });

    expect((await screen.findByRole('alert')).textContent).toContain('could not be saved');
  });
});
