import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'server', 'data');
export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : process.env.DATA_DIR
    ? path.join(DATA_DIR, 'uploads')
    : path.resolve(process.cwd(), 'server', 'uploads');

export const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(DATA_DIR, 'marid.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

export function closeDatabase(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore checkpoint errors on exit
  }
  try {
    db.close();
  } catch {
    // ignore close errors
  }
}

export function initDatabase(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS albums (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      cover_image TEXT NOT NULL,
      category TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_handle TEXT NOT NULL,
      creator_verified INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      rating INTEGER NOT NULL DEFAULT 95,
      published_at TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      is_user_created INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      album_id TEXT NOT NULL,
      src TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      width INTEGER NOT NULL DEFAULT 1600,
      height INTEGER NOT NULL DEFAULT 2000,
      aspect_ratio TEXT NOT NULL DEFAULT 'portrait',
      camera TEXT,
      location TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS album_tags (
      album_id TEXT NOT NULL,
      tag TEXT NOT NULL,
      PRIMARY KEY (album_id, tag),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS album_categories (
      album_id TEXT NOT NULL,
      category TEXT NOT NULL,
      PRIMARY KEY (album_id, category),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS album_people (
      album_id TEXT NOT NULL,
      person_id INTEGER NOT NULL,
      PRIMARY KEY (album_id, person_id),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
      FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'المدير العام',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS album_reactions (
      album_id TEXT NOT NULL,
      reaction TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (album_id, reaction),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS album_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      album_id TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT 'زائر',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      album_id TEXT,
      query TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS album_imports (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      source_url TEXT NOT NULL,
      source_url_norm TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      title_norm TEXT NOT NULL DEFAULT '',
      cover_image TEXT,
      category TEXT NOT NULL DEFAULT '',
      people_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      total_images INTEGER NOT NULL DEFAULT 0,
      downloaded_images INTEGER NOT NULL DEFAULT 0,
      failed_images INTEGER NOT NULL DEFAULT 0,
      album_id TEXT,
      status TEXT NOT NULL DEFAULT 'queued',
      stage TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      is_duplicate INTEGER NOT NULL DEFAULT 0,
      duplicate_of_album_id TEXT,
      error_message TEXT,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_albums_category ON albums(category);
    CREATE INDEX IF NOT EXISTS idx_albums_creator ON albums(creator_name);
    CREATE INDEX IF NOT EXISTS idx_albums_published ON albums(published_at);
    CREATE INDEX IF NOT EXISTS idx_photos_album ON photos(album_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_tags_tag ON album_tags(tag);
    CREATE INDEX IF NOT EXISTS idx_album_categories_cat ON album_categories(category, album_id);
    CREATE INDEX IF NOT EXISTS idx_people_name ON people(name);
    CREATE INDEX IF NOT EXISTS idx_album_people_person ON album_people(person_id);
    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_album_comments_album ON album_comments(album_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_analytics_day_album ON analytics_events(day, album_id);
    CREATE INDEX IF NOT EXISTS idx_analytics_type_day ON analytics_events(event_type, day);
    CREATE INDEX IF NOT EXISTS idx_album_imports_source_url_norm ON album_imports(source_url_norm);
    CREATE INDEX IF NOT EXISTS idx_album_imports_created ON album_imports(created_at DESC);
  `);

  // Non-destructive migrations on albums table
  const albumCols = db.prepare('PRAGMA table_info(albums)').all() as unknown as { name: string }[];
  if (!albumCols.some((c) => c.name === 'scheduled_at')) {
    db.exec('ALTER TABLE albums ADD COLUMN scheduled_at TEXT');
  }
  if (!albumCols.some((c) => c.name === 'source_website')) {
    db.exec('ALTER TABLE albums ADD COLUMN source_website TEXT');
  }
  if (!albumCols.some((c) => c.name === 'source_url')) {
    db.exec('ALTER TABLE albums ADD COLUMN source_url TEXT');
  }
  if (!albumCols.some((c) => c.name === 'photo_count')) {
    db.exec('ALTER TABLE albums ADD COLUMN photo_count INTEGER NOT NULL DEFAULT 0');
  }

  // High-scale composite indexes for 50,000+ albums & 1,000,000+ photos
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_albums_source_url ON albums(source_url);
    CREATE INDEX IF NOT EXISTS idx_albums_views_likes ON albums(views DESC, likes DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_published_created ON albums(published_at DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_rating_likes ON albums(rating DESC, likes DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_featured_likes ON albums(featured DESC, likes DESC, views DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_photo_count ON albums(photo_count DESC, views DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_cat_views ON albums(category, views DESC);
    CREATE INDEX IF NOT EXISTS idx_albums_cover ON albums(cover_image);
    CREATE INDEX IF NOT EXISTS idx_photos_src ON photos(src);

    CREATE TRIGGER IF NOT EXISTS trg_photos_after_insert
    AFTER INSERT ON photos
    BEGIN
      UPDATE albums SET photo_count = photo_count + 1 WHERE id = NEW.album_id;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_photos_after_delete
    AFTER DELETE ON photos
    BEGIN
      UPDATE albums SET photo_count = MAX(0, photo_count - 1) WHERE id = OLD.album_id;
    END;

    CREATE TABLE IF NOT EXISTS album_slug_redirects (
      old_slug TEXT PRIMARY KEY,
      album_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_album_slug_redirects_album ON album_slug_redirects(album_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS albums_fts USING fts5(
      album_id UNINDEXED,
      title,
      description,
      category,
      tags_text,
      people_text,
      tokenize = 'unicode61'
    );
  `);

  // Backfill photo_count for any existing albums where photo_count is out of sync
  const needsPhotoCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM albums a
         WHERE a.photo_count = 0 AND EXISTS (SELECT 1 FROM photos p WHERE p.album_id = a.id)`
      )
      .get() as unknown as { c: number }
  ).c;
  if (needsPhotoCount > 0) {
    db.exec(`
      UPDATE albums
      SET photo_count = (SELECT COUNT(*) FROM photos p WHERE p.album_id = albums.id)
    `);
  }

  // Backfill album_categories for any existing albums that don't have join rows yet
  const needsCatBackfill = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM albums a
         WHERE a.category != ''
           AND NOT EXISTS (SELECT 1 FROM album_categories ac WHERE ac.album_id = a.id)`
      )
      .get() as unknown as { c: number }
  ).c;
  if (needsCatBackfill > 0) {
    db.exec(`
      INSERT OR IGNORE INTO album_categories (album_id, category)
      SELECT id, category FROM albums WHERE category != ''
    `);
  }

  // Backfill FTS5 index if album count differs from FTS count
  const albumTotal = (db.prepare('SELECT COUNT(*) as c FROM albums').get() as { c: number }).c;
  const ftsTotal = (db.prepare('SELECT COUNT(*) as c FROM albums_fts').get() as { c: number }).c;
  if (albumTotal !== ftsTotal) {
    rebuildAllAlbumFts();
  }

  // Upgrade any legacy auto-generated slugs (album-<timestamp>-<hex>) to clean Arabic SEO slugs
  // and record 301 redirects so zero existing links or indexed URLs break.
  migrateLegacyAlbumSlugs();
}

const ARABIC_INDIC_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function slugifyArabicSlug(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_DIGITS[d] || d)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[^\u0621-\u064Aa-z0-9\s-]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return '';
  if (cleaned.length <= 80) return cleaned;
  const sliced = cleaned.slice(0, 80);
  const lastDash = sliced.lastIndexOf('-');
  return (lastDash > 30 ? sliced.slice(0, lastDash) : sliced).replace(/-+$/g, '');
}

export function generateUniqueAlbumSlug(titleOrSlug: string, excludeAlbumId?: string): string {
  const base = slugifyArabicSlug(titleOrSlug) || `album-${Date.now()}`;
  const findStmt = db.prepare('SELECT id FROM albums WHERE slug = ?');

  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = findStmt.get(candidate) as unknown as { id: string } | undefined;
    if (!existing || (excludeAlbumId && existing.id === excludeAlbumId)) {
      return candidate;
    }
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

export function recordAlbumSlugRedirect(oldSlug: string, albumId: string, newSlug: string): void {
  const cleanOld = (oldSlug || '').trim();
  const cleanNew = (newSlug || '').trim();
  if (!cleanOld || cleanOld === cleanNew) return;
  db.prepare(
    `INSERT INTO album_slug_redirects (old_slug, album_id)
     VALUES (?, ?)
     ON CONFLICT(old_slug) DO UPDATE SET album_id = excluded.album_id`
  ).run(cleanOld, albumId);
  // Ensure the new active slug isn't itself shadowed by an old redirect row
  db.prepare('DELETE FROM album_slug_redirects WHERE old_slug = ?').run(cleanNew);
}

function migrateLegacyAlbumSlugs(): void {
  const legacyRows = db
    .prepare("SELECT id, slug, title FROM albums WHERE slug LIKE 'album-%'")
    .all() as unknown as { id: string; slug: string; title: string }[];

  const toMigrate = legacyRows.filter((r) => /^album-\d+-[a-f0-9]+$/i.test(r.slug));
  if (toMigrate.length === 0) return;

  const updateSlugStmt = db.prepare('UPDATE albums SET slug = ? WHERE id = ?');

  db.exec('BEGIN');
  try {
    for (const row of toMigrate) {
      const seoBase = slugifyArabicSlug(row.title);
      if (!seoBase) continue;
      const nextSlug = generateUniqueAlbumSlug(seoBase, row.id);
      if (nextSlug === row.slug) continue;
      updateSlugStmt.run(nextSlug, row.id);
      recordAlbumSlugRedirect(row.slug, row.id, nextSlug);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('[marid-db] Legacy slug migration failed:', err);
  }
}

export function syncAlbumFts(albumId: string): void {
  db.prepare('DELETE FROM albums_fts WHERE album_id = ?').run(albumId);
  const album = db
    .prepare('SELECT id, title, description, category FROM albums WHERE id = ?')
    .get(albumId) as unknown as
    | { id: string; title: string; description: string; category: string }
    | undefined;
  if (!album) return;

  const catsText = (
    db
      .prepare('SELECT category FROM album_categories WHERE album_id = ?')
      .all(albumId) as unknown as { category: string }[]
  )
    .map((r) => r.category)
    .join(' ');

  const tagsText = (
    db.prepare('SELECT tag FROM album_tags WHERE album_id = ?').all(albumId) as unknown as {
      tag: string;
    }[]
  )
    .map((r) => r.tag)
    .join(' ');

  const peopleText = (
    db
      .prepare(
        `SELECT p.name FROM album_people ap
         INNER JOIN people p ON p.id = ap.person_id
         WHERE ap.album_id = ?`
      )
      .all(albumId) as unknown as { name: string }[]
  )
    .map((r) => r.name)
    .join(' ');

  db.prepare(
    `INSERT INTO albums_fts (album_id, title, description, category, tags_text, people_text)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(album.id, album.title, album.description, catsText || album.category, tagsText, peopleText);
}

export function removeAlbumFts(albumId: string): void {
  db.prepare('DELETE FROM albums_fts WHERE album_id = ?').run(albumId);
}

export function rebuildAllAlbumFts(): void {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM albums_fts');
    db.exec(`
      INSERT INTO albums_fts (album_id, title, description, category, tags_text, people_text)
      SELECT
        a.id,
        a.title,
        a.description,
        COALESCE(
          (SELECT GROUP_CONCAT(ac.category, ' ') FROM album_categories ac WHERE ac.album_id = a.id),
          a.category
        ),
        COALESCE((SELECT GROUP_CONCAT(t.tag, ' ') FROM album_tags t WHERE t.album_id = a.id), ''),
        COALESCE((
          SELECT GROUP_CONCAT(p.name, ' ')
          FROM album_people ap
          INNER JOIN people p ON p.id = ap.person_id
          WHERE ap.album_id = a.id
        ), '')
      FROM albums a
    `);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function logAdminAction(
  adminUsername: string,
  action: string,
  target = '',
  details = ''
): void {
  db.prepare(
    'INSERT INTO admin_audit_logs (admin_username, action, target, details) VALUES (?, ?, ?, ?)'
  ).run(adminUsername, action, target, details);
}
