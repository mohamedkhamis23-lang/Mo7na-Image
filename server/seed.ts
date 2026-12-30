import { db } from './db';
import { CATEGORIES } from '../src/data/galleries';

const LEGACY_DEMO_ALBUM_IDS = [
  'alb-01',
  'alb-02',
  'alb-03',
  'alb-04',
  'alb-05',
  'alb-06',
  'alb-07',
  'alb-08',
  'alb-09',
  'alb-10',
  'alb-11',
  'alb-12',
  'alb-13',
  'alb-14',
];

export function seedIfEmpty(): void {
  // Purge previously auto-seeded demo albums (never touches admin-created albums)
  const placeholders = LEGACY_DEMO_ALBUM_IDS.map(() => '?').join(',');
  const removed = db
    .prepare(
      `DELETE FROM albums WHERE is_user_created = 0 AND id IN (${placeholders})`
    )
    .run(...LEGACY_DEMO_ALBUM_IDS);
  if (Number(removed.changes || 0) > 0) {
    console.log(`[seed] Purged ${removed.changes} legacy demo albums from SQLite.`);
  }

  // Ensure starter categories exist only on a brand-new empty categories table
  const catCount = db.prepare('SELECT COUNT(*) as count FROM categories').get() as { count: number };
  if (catCount.count === 0) {
    const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, ?)');
    CATEGORIES.forEach((name, idx) => insertCat.run(name, idx));
  }
}
