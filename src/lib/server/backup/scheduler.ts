import { createBackup } from '../backup';
import { writeCompletion } from '../logging';

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;

export function getNextBackupTime(now = new Date(), configured = process.env.BACKUP_TIME || '02:00'): Date {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(configured);
  if (!match) throw new Error('BACKUP_TIME must use 24-hour HH:MM format.');
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  const next = new Date(now);
  next.setHours(hours, minutes, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next;
}

async function runScheduledBackup(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const backup = await createBackup();
    try {
      await writeCompletion({
        actor: 'system', action: 'backup.daily', code: 'BACKUP_OK',
        outcome: 'success', message: `Created verified archive ${backup.name}.`
      });
    } catch (error) {
      console.error('Scheduled Swatchbox backup succeeded, but its completion log could not be written.', error);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown backup error.';
    console.error('Scheduled Swatchbox backup failed:', reason);
    try {
      await writeCompletion({
        actor: 'system', action: 'backup.daily', code: 'ERR_BACKUP_FAILED',
        outcome: 'failure', message: reason
      });
    } catch (loggingError) {
      console.error('Scheduled Swatchbox backup failure could not be recorded in the operational log.', loggingError);
    }
  } finally {
    running = false;
    scheduleNext();
  }
}

function scheduleNext(): void {
  if (timer) clearTimeout(timer);
  const delay = Math.max(1000, getNextBackupTime().getTime() - Date.now());
  timer = setTimeout(() => void runScheduledBackup(), delay);
  timer.unref();
}

export function startBackupScheduler(): void {
  if (!timer) scheduleNext();
}
