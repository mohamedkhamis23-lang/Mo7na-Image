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
  db.exec('CREATE INDEX IF NOT EXISTS idx_albums_source_url ON albums(source_url)');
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
