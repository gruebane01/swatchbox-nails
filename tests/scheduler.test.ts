import { describe, expect, it } from 'vitest';
import { getNextBackupTime } from '../src/lib/server/backup/scheduler';

describe('daily backup schedule', () => {
  it('selects the next server-local configured time', () => {
    const afterConfiguredTime = new Date(2026, 11, 28, 2, 0, 1);
    expect(getNextBackupTime(afterConfiguredTime, '02:00'))
      .toEqual(new Date(2026, 11, 29, 2, 0, 0));
    expect(getNextBackupTime(new Date(2026, 11, 28, 1, 0, 0), '02:00'))
      .toEqual(new Date(2026, 11, 28, 2, 0, 0));
  });

  it('rejects invalid configured times rather than silently changing the schedule', () => {
    expect(() => getNextBackupTime(new Date(), '25:30')).toThrow('BACKUP_TIME must use 24-hour HH:MM format.');
  });
});
