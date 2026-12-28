import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db';
import { getInventory, getTaxonomy, type CatalogFilter } from '$lib/server/catalog';
import { hashPassword, setAdminMode, verifyPassword } from '$lib/server/auth';
import { requireAdmin, requireUser } from '$lib/server/request-auth';
import { readLogEntries, writeCompletion } from '$lib/server/logging';
import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { createBackup, listBackups } from '$lib/server/backup';

const photosDir = () => join(process.env.DATA_DIR || join(process.cwd(), 'data'), 'photos');
const actor = (username: string) => username || 'unauthenticated';

async function logged(user: { username: string }, action: string, code: string, outcome: 'success' | 'warning' = 'success', message = '') {
  await writeCompletion({ actor: actor(user.username), action, code, outcome, message });
}

async function failed(user: { username: string }, action: string, code: string, message: string) {
  await writeCompletion({ actor: actor(user.username), action, code, outcome: 'failure', message });
  return fail(400, { message });
}

function formText(form: FormData, key: string): string {
  return String(form.get(key) ?? '').trim();
}

function formList(form: FormData, key: string): string[] {
  return form.getAll(key).map((value) => String(value).trim()).filter(Boolean);
}

function validWebsite(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function setTags(polishId: number, form: FormData) {
  const db = getDb();
  const add = db.prepare('INSERT OR IGNORE INTO tags(category, name) VALUES (?, ?)');
  const find = db.prepare('SELECT id FROM tags WHERE category = ? AND name = ?');
  const link = db.prepare('INSERT OR IGNORE INTO polish_tags(polish_id, tag_id) VALUES (?, ?)');
  db.prepare('DELETE FROM polish_tags WHERE polish_id = ?').run(polishId);
  for (const category of ['color', 'finish', 'effect']) {
    const newTag = formText(form, `new-${category}`);
    const names = [...formList(form, category), ...(newTag ? [newTag] : [])];
    for (const name of new Set(names)) {
      add.run(category, name);
      const tag = find.get(category, name) as { id: number };
      link.run(polishId, tag.id);
    }
  }
}

export const load: PageServerLoad = async ({ cookies, url }) => {
  const user = requireUser(cookies);
  const filters: Required<CatalogFilter> = {
    search: url.searchParams.get('q') ?? '',
    brands: url.searchParams.getAll('brand'),
    types: url.searchParams.getAll('type'),
    colors: url.searchParams.getAll('color'),
    finishes: url.searchParams.getAll('finish'),
    effects: url.searchParams.getAll('effect'),
    sort: url.searchParams.get('sort') ?? 'name'
  };
  const screen = url.searchParams.get('screen') ?? 'inventory';
  const inventory = getInventory(user.id, filters);
  const data = {
    user, screen, filters, inventory, totalPolishes: (getDb().prepare('SELECT COUNT(*) AS count FROM polishes').get() as { count: number }).count, taxonomy: getTaxonomy(),
    selected: Number(url.searchParams.get('id') ?? 0),
    accounts: [] as { id: number; username: string; role: string; active: boolean }[],
    backups: [] as { name: string; size: number; created: number }[],
    logs: [] as Record<string, unknown>[]
  };
  if (screen === 'admin') {
    data.accounts = (getDb().prepare('SELECT id, username, role, active FROM users ORDER BY id')
      .all() as { id: number; username: string; role: string; active: number }[])
      .map((account) => ({ ...account, active: Boolean(account.active) }));
    data.backups = await listBackups();
  }
  if (screen === 'logs') data.logs = await readLogEntries();
  await writeCompletion({ actor: user.username, action: 'app.view', code: 'VIEW_COMPLETE', outcome: 'success' });
  return data;
};

export const actions: Actions = {
  enableAdmin: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    if (user.role !== 'admin') return failed(user, 'auth.admin_mode', 'ERR_ADMIN_REQUIRED', 'Administrator access is required.');
    const form = await request.formData();
    const row = getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
    if (!verifyPassword(String(form.get('password') ?? ''), row.password_hash)) {
      await writeCompletion({ actor: user.username, action: 'auth.admin_mode', code: 'ERR_ADMIN_PASSWORD', outcome: 'failure', message: 'Administrator mode reauthentication failed.' });
      return fail(400, { message: 'Password check failed. Admin Mode remains off.' });
    }
    setAdminMode(user.sessionId, true);
    await logged(user, 'auth.admin_mode', 'ADMIN_MODE_ON');
    return { success: true };
  },
  disableAdmin: async ({ cookies }) => {
    const user = requireUser(cookies);
    setAdminMode(user.sessionId, false);
    await logged(user, 'auth.admin_mode', 'ADMIN_MODE_OFF');
    return { success: true };
  },
  savePolish: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const id = Number(form.get('id') || 0);
    const name = formText(form, 'name');
    const brandId = Number(form.get('brandId'));
    const typeId = Number(form.get('typeId'));
    const collectionId = formText(form, 'collectionId') || null;
    if (!name || !brandId || !typeId) return failed(user, 'polish.save', 'ERR_INVALID_POLISH', 'Name, brand, and product type are required.');

    const db = getDb();
    const duplicate = db.prepare(`
      SELECT p.id FROM polishes p WHERE p.brand_id = ? AND p.name = ? COLLATE NOCASE AND p.id != ?
    `).get(brandId, name, id) as { id: number } | undefined;
    const save = db.transaction(() => {
      if (id) {
        const result = db.prepare(`UPDATE polishes SET name = ?, brand_id = ?, type_id = ?, collection_id = ?, notes = ? WHERE id = ?`)
          .run(name, brandId, typeId, collectionId, formText(form, 'notes'), id);
        if (!result.changes) return 0;
        setTags(id, form);
        return id;
      } else {
        const result = db.prepare(`INSERT INTO polishes(name, brand_id, type_id, collection_id, notes) VALUES (?, ?, ?, ?, ?)`)
          .run(name, brandId, typeId, collectionId, formText(form, 'notes'));
        const polishId = Number(result.lastInsertRowid);
        setTags(polishId, form);
        return polishId;
      }
    });
    let polishId: number;
    try {
      polishId = save();
      if (!polishId) return failed(user, 'polish.save', 'ERR_INVALID_POLISH', 'The selected brand or product type no longer exists.');
    } catch (error) {
      if (String(error).includes('polishes.collection_id')) return failed(user, 'polish.save', 'ERR_DUPLICATE_COLLECTION_ID', 'That collection ID is already in use.');
      throw error;
    }
    const duplicateMessage = duplicate ? `Possible duplicate saved: polish #${polishId}.` : '';
    await logged(user, id ? 'polish.update' : 'polish.create', duplicate ? 'WARN_DUPLICATE_MATCH' : 'POLISH_SAVED', duplicate ? 'warning' : 'success', duplicateMessage);
    redirect(303, `/?screen=detail&id=${polishId}`);
  },
  deletePolish: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const id = Number(form.get('id'));
    const db = getDb();
    const files = db.prepare('SELECT filename FROM photos WHERE polish_id = ?').all(id) as { filename: string }[];
    db.prepare('DELETE FROM polishes WHERE id = ?').run(id);
    await Promise.all(files.map(({ filename }) => unlink(join(photosDir(), filename)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    })));
    await logged(user, 'polish.delete', 'POLISH_DELETED', 'success', `Deleted polish #${id}.`);
    redirect(303, '/');
  },
  saveRating: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const polishId = Number(form.get('polishId'));
    const value = Number(form.get('value'));
    if (!Number.isFinite(value) || value < 0.5 || value > 5 || value * 2 % 1 !== 0) {
      return failed(user, 'rating.set', 'ERR_INVALID_RATING', 'Choose a rating from 0.5 to 5 in half-star steps.');
    }
    getDb().prepare(`INSERT INTO ratings(polish_id, user_id, value) VALUES (?, ?, ?)
      ON CONFLICT(polish_id, user_id) DO UPDATE SET value = excluded.value`).run(polishId, user.id, value);
    await logged(user, 'rating.set', 'RATING_SAVED');
    return { success: true };
  },
  clearRating: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    getDb().prepare('DELETE FROM ratings WHERE polish_id = ? AND user_id = ?').run(Number(form.get('polishId')), user.id);
    await logged(user, 'rating.clear', 'RATING_CLEARED');
    return { success: true };
  },
  deleteFormerRating: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    requireAdmin(user);
    const form = await request.formData();
    const polishId = Number(form.get('polishId'));
    const userId = Number(form.get('userId'));
    const target = getDb().prepare('SELECT active FROM users WHERE id = ?').get(userId) as { active: number } | undefined;
    if (!target || target.active) return failed(user, 'rating.delete_former', 'ERR_ACTIVE_RATING', 'Only inactive users’ ratings can be deleted here.');
    getDb().prepare('DELETE FROM ratings WHERE polish_id = ? AND user_id = ?').run(polishId, userId);
    await logged(user, 'rating.delete_former', 'FORMER_RATING_DELETED');
    redirect(303, `/?screen=detail&id=${polishId}`);
  },
  savePersonalNote: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const polishId = Number(form.get('polishId'));
    const note = String(form.get('note') ?? '').slice(0, 10000);
    if (note.trim()) {
      getDb().prepare(`INSERT INTO personal_notes(polish_id, user_id, note) VALUES (?, ?, ?)
        ON CONFLICT(polish_id, user_id) DO UPDATE SET note = excluded.note`).run(polishId, user.id, note);
    } else {
      getDb().prepare('DELETE FROM personal_notes WHERE polish_id = ? AND user_id = ?').run(polishId, user.id);
    }
    await logged(user, 'personal_note.save', 'PERSONAL_NOTE_SAVED');
    redirect(303, `/?screen=detail&id=${polishId}`);
  },
  addBrand: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const name = formText(form, 'name');
    const website = formText(form, 'website');
    if (!name) return failed(user, 'brand.create', 'ERR_INVALID_BRAND', 'Brand name is required.');
    if (!validWebsite(website)) return failed(user, 'brand.create', 'ERR_INVALID_WEBSITE', 'Website must use an http or https URL.');
    try {
      getDb().prepare('INSERT INTO brands(name, website) VALUES (?, ?)').run(name, website);
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'brand.create', 'ERR_DUPLICATE_BRAND', 'A brand with that name already exists.');
      throw error;
    }
    await logged(user, 'brand.create', 'BRAND_CREATED');
    redirect(303, '/?screen=brands');
  },
  updateBrand: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const id = Number(form.get('id'));
    const name = formText(form, 'name');
    const website = formText(form, 'website');
    if (!name) return failed(user, 'brand.update', 'ERR_INVALID_BRAND', 'Brand name is required.');
    if (!validWebsite(website)) return failed(user, 'brand.update', 'ERR_INVALID_WEBSITE', 'Website must use an http or https URL.');
    try {
      getDb().prepare('UPDATE brands SET name = ?, website = ? WHERE id = ?').run(name, website, id);
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'brand.update', 'ERR_DUPLICATE_BRAND', 'A brand with that name already exists.');
      throw error;
    }
    await logged(user, 'brand.update', 'BRAND_UPDATED');
    redirect(303, '/?screen=brands');
  },
  deleteBrand: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    try {
      getDb().prepare('DELETE FROM brands WHERE id = ?').run(Number(form.get('id')));
    } catch (error) {
      if (String(error).includes('FOREIGN KEY')) return failed(user, 'brand.delete', 'ERR_BRAND_IN_USE', 'Reassign or delete associated polishes before removing this brand.');
      throw error;
    }
    await logged(user, 'brand.delete', 'BRAND_DELETED');
    redirect(303, '/?screen=brands');
  },
  addType: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const name = formText(form, 'name');
    if (!name) return failed(user, 'type.create', 'ERR_INVALID_TYPE', 'Product type name is required.');
    try {
      getDb().prepare('INSERT INTO product_types(name) VALUES (?)').run(name);
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'type.create', 'ERR_DUPLICATE_TYPE', 'That product type already exists.');
      throw error;
    }
    await logged(user, 'type.create', 'TYPE_CREATED');
    redirect(303, '/?screen=taxonomy');
  },
  updateType: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const name = formText(form, 'name');
    try {
      getDb().prepare('UPDATE product_types SET name = ? WHERE id = ?').run(name, Number(form.get('id')));
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'type.update', 'ERR_DUPLICATE_TYPE', 'That product type already exists.');
      throw error;
    }
    await logged(user, 'type.update', 'TYPE_UPDATED');
    redirect(303, '/?screen=taxonomy');
  },
  deleteType: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    try {
      getDb().prepare('DELETE FROM product_types WHERE id = ?').run(Number(form.get('id')));
    } catch (error) {
      if (String(error).includes('FOREIGN KEY')) return failed(user, 'type.delete', 'ERR_TYPE_IN_USE', 'Reassign polishes before removing this product type.');
      throw error;
    }
    await logged(user, 'type.delete', 'TYPE_DELETED');
    redirect(303, '/?screen=taxonomy');
  },
  addTag: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const category = formText(form, 'category');
    const name = formText(form, 'name');
    if (!['color', 'finish', 'effect'].includes(category) || !name) return failed(user, 'tag.create', 'ERR_INVALID_TAG', 'Choose a tag category and name.');
    try {
      getDb().prepare('INSERT INTO tags(category, name) VALUES (?, ?)').run(category, name);
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'tag.create', 'ERR_DUPLICATE_TAG', 'That tag already exists in this category.');
      throw error;
    }
    await logged(user, 'tag.create', 'TAG_CREATED');
    redirect(303, '/?screen=taxonomy');
  },
  renameTag: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const name = formText(form, 'name');
    try {
      getDb().prepare('UPDATE tags SET name = ? WHERE id = ?').run(name, Number(form.get('id')));
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'tag.rename', 'ERR_DUPLICATE_TAG', 'That tag already exists in this category.');
      throw error;
    }
    await logged(user, 'tag.rename', 'TAG_RENAMED');
    redirect(303, '/?screen=taxonomy');
  },
  deleteTag: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    getDb().prepare('DELETE FROM tags WHERE id = ?').run(Number(form.get('id')));
    await logged(user, 'tag.delete', 'TAG_DELETED');
    redirect(303, '/?screen=taxonomy');
  },
  uploadPhoto: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const polishId = Number(form.get('polishId'));
    const image = form.get('image');
    if (!(image instanceof File) || !image.size) return failed(user, 'photo.upload', 'ERR_IMAGE_MISSING', 'Choose an image to upload.');
    if (image.size > 25 * 1024 * 1024) return failed(user, 'photo.upload', 'ERR_IMAGE_TOO_LARGE', 'Images must be 25 MB or smaller.');
    const filename = `${randomUUID()}.webp`;
    const dir = photosDir();
    await mkdir(dir, { recursive: true });
    try {
      const buffer = Buffer.from(await image.arrayBuffer());
      const metadata = await sharp(buffer, { limitInputPixels: 100_000_000 }).rotate().resize({
        width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true
      }).webp({ quality: 82 }).toBuffer();
      await sharp(metadata).toFile(join(dir, filename));
      const db = getDb();
      const addPhoto = db.transaction(() => {
        const cover = (db.prepare('SELECT COUNT(*) AS count FROM photos WHERE polish_id = ?').get(polishId) as { count: number }).count === 0;
        db.prepare('INSERT INTO photos(polish_id, filename, label, is_cover) VALUES (?, ?, ?, ?)')
          .run(polishId, filename, image.name.slice(0, 200), cover ? 1 : 0);
      });
      addPhoto();
    } catch (error) {
      await unlink(join(dir, filename)).catch(() => undefined);
      return failed(user, 'photo.upload', 'ERR_IMAGE_UNSUPPORTED', 'This image could not be processed. Use a supported image format, or try a JPEG or PNG.');
    }
    await logged(user, 'photo.upload', 'PHOTO_SAVED');
    redirect(303, `/?screen=detail&id=${polishId}`);
  },
  setCover: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const id = Number(form.get('photoId'));
    const db = getDb();
    const photo = db.prepare('SELECT polish_id FROM photos WHERE id = ?').get(id) as { polish_id: number } | undefined;
    if (!photo) return failed(user, 'photo.cover', 'ERR_PHOTO_NOT_FOUND', 'Photo was not found.');
    db.transaction(() => {
      db.prepare('UPDATE photos SET is_cover = 0 WHERE polish_id = ?').run(photo.polish_id);
      db.prepare('UPDATE photos SET is_cover = 1 WHERE id = ?').run(id);
    })();
    await logged(user, 'photo.cover', 'PHOTO_COVER_SET');
    redirect(303, `/?screen=detail&id=${photo.polish_id}`);
  },
  removePhoto: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    const form = await request.formData();
    const id = Number(form.get('photoId'));
    const db = getDb();
    const photo = db.prepare('SELECT polish_id, filename, is_cover FROM photos WHERE id = ?').get(id) as { polish_id: number; filename: string; is_cover: number } | undefined;
    if (!photo) return failed(user, 'photo.delete', 'ERR_PHOTO_NOT_FOUND', 'Photo was not found.');
    db.transaction(() => {
      db.prepare('DELETE FROM photos WHERE id = ?').run(id);
      if (photo.is_cover) {
        const next = db.prepare('SELECT id FROM photos WHERE polish_id = ? ORDER BY id LIMIT 1').get(photo.polish_id) as { id: number } | undefined;
        if (next) db.prepare('UPDATE photos SET is_cover = 1 WHERE id = ?').run(next.id);
      }
    })();
    await unlink(join(photosDir(), photo.filename)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    await logged(user, 'photo.delete', 'PHOTO_DELETED');
    redirect(303, `/?screen=detail&id=${photo.polish_id}`);
  },
  createAccount: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    requireAdmin(user);
    const form = await request.formData();
    const username = formText(form, 'username');
    const password = String(form.get('password') ?? '');
    const role = formText(form, 'role') === 'admin' ? 'admin' : 'member';
    if (!username || password.length < 12) return failed(user, 'account.create', 'ERR_INVALID_ACCOUNT', 'Enter a username and a password of at least 12 characters.');
    try {
      getDb().prepare('INSERT INTO users(username, password_hash, role) VALUES (?, ?, ?)').run(username, hashPassword(password), role);
    } catch (error) {
      if (String(error).includes('UNIQUE')) return failed(user, 'account.create', 'ERR_DUPLICATE_ACCOUNT', 'That username is already in use.');
      throw error;
    }
    await logged(user, 'account.create', 'ACCOUNT_CREATED');
    redirect(303, '/?screen=admin');
  },
  resetPassword: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    requireAdmin(user);
    const form = await request.formData();
    const targetId = Number(form.get('userId'));
    const password = String(form.get('password') ?? '');
    if (password.length < 12) return failed(user, 'account.password_reset', 'ERR_WEAK_PASSWORD', 'Use a password of at least 12 characters.');
    getDb().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), targetId);
    getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    await logged(user, 'account.password_reset', 'PASSWORD_RESET');
    redirect(303, '/?screen=admin');
  },
  deactivateAccount: async ({ request, cookies }) => {
    const user = requireUser(cookies);
    requireAdmin(user);
    const form = await request.formData();
    const targetId = Number(form.get('userId'));
    const db = getDb();
    const target = db.prepare('SELECT id, role, active FROM users WHERE id = ?').get(targetId) as { id: number; role: string; active: number } | undefined;
    if (!target || !target.active) return failed(user, 'account.deactivate', 'ERR_ACCOUNT_NOT_ACTIVE', 'Account is already inactive.');
    const activeAdmins = (db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND active = 1").get() as { count: number }).count;
    if (target.role === 'admin' && activeAdmins <= 1) return failed(user, 'account.deactivate', 'ERR_LAST_ADMIN', 'The last active administrator cannot be deactivated.');
    db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    await logged(user, 'account.deactivate', 'ACCOUNT_DEACTIVATED');
    redirect(303, '/?screen=admin');
  },
  backupNow: async ({ cookies }) => {
    const user = requireUser(cookies);
    requireAdmin(user);
    try {
      const backup = await createBackup();
      await logged(user, 'backup.manual', 'BACKUP_OK', 'success', `Created verified archive ${backup.name}.`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Backup failed for an unknown reason.';
      await writeCompletion({ actor: user.username, action: 'backup.manual', code: 'ERR_BACKUP_FAILED', outcome: 'failure', message: reason });
      return fail(500, { message: `Backup failed: ${reason}` });
    }
    redirect(303, '/?screen=admin');
  }
};
