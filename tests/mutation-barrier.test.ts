import { describe, expect, it } from 'vitest';
import { withMutationBarrier } from '../src/lib/server/mutation-barrier';

describe('mutation barrier', () => {
  it('serializes requests and permits nested operations within the active request', async () => {
    const events: string[] = [];
    let beginFirst!: () => void;
    let releaseFirst!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      beginFirst = resolve;
    });
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withMutationBarrier(async () => {
      events.push('first-start');
      beginFirst();
      await firstGate;
      await withMutationBarrier(() => events.push('nested'));
      events.push('first-end');
    });
    await firstStarted;

    const second = withMutationBarrier(() => events.push('second'));
    expect(events).toEqual(['first-start']);
    releaseFirst();
    await Promise.all([first, second]);

    expect(events).toEqual(['first-start', 'nested', 'first-end', 'second']);
  });
});
