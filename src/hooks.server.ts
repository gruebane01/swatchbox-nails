import type { Handle, ServerInit } from '@sveltejs/kit';
import { startBackupScheduler } from '$lib/server/backup/scheduler';
import { withMutationBarrier } from '$lib/server/mutation-barrier';

export const init: ServerInit = () => {
  startBackupScheduler();
};

export const handle: Handle = async ({ event, resolve }) => {
  return withMutationBarrier(() => resolve(event));
};
