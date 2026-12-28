import { error, redirect } from '@sveltejs/kit';
import type { Cookies } from '@sveltejs/kit';
import { findSession } from './auth';

export interface AuthenticatedUser {
  id: number;
  username: string;
  role: 'admin' | 'member';
  adminMode: boolean;
  sessionId: string;
}

export function currentUser(cookies: Cookies): AuthenticatedUser | null {
  const token = cookies.get('swatchbox_session');
  if (!token) return null;
  const session = findSession(token);
  if (!session) {
    cookies.delete('swatchbox_session', { path: '/' });
    return null;
  }
  return {
    id: session.user_id,
    username: session.username,
    role: session.role,
    adminMode: session.role === 'admin' && Boolean(session.admin_mode),
    sessionId: session.id
  };
}

export function requireUser(cookies: Cookies): AuthenticatedUser {
  const user = currentUser(cookies);
  if (!user) redirect(303, '/login');
  return user;
}

export function requireAdmin(user: AuthenticatedUser): void {
  if (user.role !== 'admin' || !user.adminMode) error(403, 'Administrator mode is required for this action.');
}
