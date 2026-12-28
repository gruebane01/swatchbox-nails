import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, readdirSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLogEntries, writeCompletion } from '../src/lib/server/logging';

let dataDir = '';
const originalLogDays = process.env.LOG_MAX_AGE_DAYS;

afterEach(() => {
  if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  dataDir = '';
  delete process.env.DATA_DIR;
  if (originalLogDays === undefined) delete process.env.LOG_MAX_AGE_DAYS;
  else process.env.LOG_MAX_AGE_DAYS = originalLogDays;
});

describe('operational log storage', () => {
  it('writes structured entries with redacted secrets and reads them newest-first', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'swatchbox-logs-'));
    process.env.DATA_DIR = dataDir;
    await writeCompletion({
      actor: 'Jen', action: 'auth.login', code: 'ERR_INVALID_CREDENTIALS',
      outcome: 'failure', message: 'password=do-not-log'
    });
    const entries = await readLogEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ level: 'error', action: 'auth.login', outcome: 'failure' });
    expect(JSON.stringify(entries)).not.toContain('do-not-log');
    expect(readdirSync(join(dataDir, 'logs'))[0]).toMatch(/^operations-\d{4}-\d{2}-\d{2}\.ndjson$/);
  });

  it('removes expired daily log files during rotation', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'swatchbox-log-rotation-'));
    process.env.DATA_DIR = dataDir;
    process.env.LOG_MAX_AGE_DAYS = '1';
    const logs = join(dataDir, 'logs');
    const expired = join(logs, 'operations-2000-01-01.ndjson');
    mkdirSync(logs, { recursive: true });
    writeFileSync(expired, '{"level":"info"}\n');
    const old = new Date('2000-01-01T00:00:00Z');
    utimesSync(expired, old, old);
    await writeCompletion({ actor: 'Jen', action: 'app.view', code: 'VIEW_COMPLETE', outcome: 'success' });
    expect(readdirSync(logs)).not.toContain('operations-2000-01-01.ndjson');
  });
});
