import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getDb } from '$lib/server/db';
import { requireUser } from '$lib/server/request-auth';
import { writeCompletion } from '$lib/server/logging';

export const GET: RequestHandler = async ({ params, cookies }) => {
  const user = requireUser(cookies);
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id < 1) error(404, 'Photo not found.');
  const photo = getDb().prepare('SELECT filename FROM photos WHERE id = ?').get(id) as { filename: string } | undefined;
  if (!photo) error(404, 'Photo not found.');
  const directory = process.env.DATA_DIR || join(process.cwd(), 'data');
  let contents: Buffer;
  try {
    contents = await readFile(join(directory, 'photos', photo.filename));
  } catch (cause) {
    await writeCompletion({ actor: user.username, action: 'photo.read', code: 'ERR_PHOTO_UNAVAILABLE', outcome: 'failure', message: `Photo ${id} is missing from storage.` });
    error(404, 'Photo is not available.');
  }
  await writeCompletion({ actor: user.username, action: 'photo.read', code: 'PHOTO_READ', outcome: 'success' });
  return new Response(new Uint8Array(contents), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff'
    }
  });
};
