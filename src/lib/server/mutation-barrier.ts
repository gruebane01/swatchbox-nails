import { AsyncLocalStorage } from 'node:async_hooks';

const activeBarrier = new AsyncLocalStorage<boolean>();
let tail = Promise.resolve();

export async function withMutationBarrier<T>(operation: () => Promise<T> | T): Promise<T> {
  if (activeBarrier.getStore()) return operation();

  const previous = tail;
  let release!: () => void;
  tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await activeBarrier.run(true, operation);
  } finally {
    release();
  }
}
