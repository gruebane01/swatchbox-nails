import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDb } from './db';

const SESSION_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createSession(userId: number): { id: string; token: string } {
  const db = getDb();
  const id = randomBytes(18).toString('hex');
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(id, user_id, token_hash, last_seen) VALUES (?, ?, ?, ?)')
    .run(id, userId, createHash('sha256').update(token).digest('hex'), new Date().toISOString());
  return { id, token };
}

export function findSession(token: string): {
  id: string;
  admin_mode: number;
  user_id: number;
  username: string;
  role: 'admin' | 'member';
  active: number;
} | undefined {
  const db = getDb();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const session = db.prepare(`
    SELECT s.id, s.admin_mode, u.id AS user_id, u.username, u.role, u.active, s.last_seen
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?
  `).get(tokenHash) as ({
    id: string; admin_mode: number; user_id: number; username: string;
    role: 'admin' | 'member'; active: number; last_seen: string;
  } | undefined);
  if (!session || !session.active) {
    if (session) db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    return undefined;
  }
  const age = Date.now() - new Date(session.last_seen).getTime();
  if (!Number.isFinite(age) || age > SESSION_DAYS * 24 * 60 * 60 * 1000) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    return undefined;
  }
  db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(new Date().toISOString(), session.id);
  return session;
}

export function deleteSession(id: string): void {
  getDb().prepare('DELETE FROM sessions WHERE id = ?').run(id);
}

export function setAdminMode(id: string, enabled: boolean): void {
  getDb().prepare('UPDATE sessions SET admin_mode = ? WHERE id = ?').run(enabled ? 1 : 0, id);
}

export function establishInitialAdmin(username: string, password: string): void {
  if (!username.trim() || password.length < 12) throw new Error('Use a username and a password of at least 12 characters.');
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (count > 0) throw new Error('An account already exists; use the recovery command instead.');
  db.prepare('INSERT INTO users(username, password_hash, role) VALUES (?, ?, ?)').run(username.trim(), hashPassword(password), 'admin');
}
