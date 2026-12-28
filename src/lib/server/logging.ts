import { appendFile, mkdir, readdir, stat, unlink, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export interface Completion {
  actor: string;
  action: string;
  code: string;
  outcome: 'success' | 'warning' | 'failure';
  message?: string;
  level?: LogLevel;
}

const directory = () => join(process.env.DATA_DIR || join(process.cwd(), 'data'), 'logs');
const logName = (date: string) => `operations-${date}.ndjson`;
const safeMessage = (message: string): string => message
  .replace(/(?:password|passphrase|secret|token)\s*[:=]\s*\S+/gi, '[redacted]')
  .slice(0, 500);

export async function writeCompletion(entry: Completion): Promise<void> {
  const timestamp = new Date().toISOString();
  const correlationId = randomUUID();
  const level = entry.level ?? (entry.outcome === 'failure' ? 'error' : entry.outcome === 'warning' ? 'warn' : 'info');
  const record = {
    timestamp, level, correlationId, actor: entry.actor, action: entry.action,
    code: entry.code, outcome: entry.outcome, message: safeMessage(entry.message ?? '')
  };
  const dir = directory();
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await appendFile(join(dir, logName(timestamp.slice(0, 10))), `${JSON.stringify(record)}\n`, { mode: 0o600 });
    await rotateLogs();
  } catch (error) {
    console.error('Swatchbox could not write an operational log entry.', error);
    throw new Error('The operation completed, but its required log entry could not be written. Notify the system operator.');
  }
}

async function rotateLogs(): Promise<void> {
  const dir = directory();
  const names = (await readdir(dir)).filter((name) => /^operations-\d{4}-\d{2}-\d{2}\.ndjson$/.test(name)).sort();
  const maxBytes = Math.max(1, Number(process.env.LOG_MAX_SIZE_MB || 20)) * 1024 * 1024;
  const maxAge = Math.max(1, Number(process.env.LOG_MAX_AGE_DAYS || 14)) * 86400000;
  const files = await Promise.all(names.map(async (name) => {
    const path = join(dir, name);
    const details = await stat(path);
    return { path, size: details.size, mtime: details.mtimeMs };
  }));
  let total = files.reduce((sum, file) => sum + file.size, 0);
  for (const file of files.sort((a, b) => a.mtime - b.mtime)) {
    if (Date.now() - file.mtime > maxAge) {
      await unlink(file.path);
      total -= file.size;
    } else if (total > maxBytes && file.path.endsWith(logName(new Date().toISOString().slice(0, 10)))) {
      const lines = (await readFile(file.path, 'utf8')).split('\n').filter(Boolean);
      while (lines.length > 1 && total > maxBytes) {
        total -= Buffer.byteLength(`${lines.shift()}\n`);
      }
      const remaining = `${lines.join('\n')}\n`;
      await writeFile(file.path, remaining, { mode: 0o600 });
      total -= file.size - Buffer.byteLength(remaining);
    } else if (total > maxBytes) {
      await unlink(file.path);
      total -= file.size;
    }
  }
}

export async function readLogEntries(): Promise<Record<string, unknown>[]> {
  const dir = directory();
  try {
    const files = (await readdir(dir)).filter((name) => /^operations-\d{4}-\d{2}-\d{2}\.ndjson$/.test(name)).sort();
    const entries = (await Promise.all(files.map(async (name) =>
      (await readFile(join(dir, name), 'utf8')).split('\n').filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
    ))).flat();
    return entries.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
