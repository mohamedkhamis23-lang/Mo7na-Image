import { db } from './db';
import { CATEGORIES, INITIAL_ALBUMS } from '../src/data/galleries';

export function seedIfEmpty(): void {
  // Always ensure default categories exist if categories table is empty
  const catCount = db.prepare('SELECT COUNT(*) as count FROM categories').get() as { count: number };
  if (catCount.count === 0) {
    const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, ?)');
    CATEGORIES.forEach((name, idx) => insertCat.run(name, idx));
  }

  if (process.env.SKIP_SEED === 'true') {
    return;
  }

  const row = db.prepare('SELECT COUNT(*) as count FROM albums').get() as { count: number };
  if (row && row.count > 0) {
    return;
  }

  const insertAlbum = db.prepare(`
    INSERT INTO albums (
      id, slug, title, description, cover_image, category,
      creator_name, creator_handle, creator_verified,
      views, likes, rating, published_at, featured, is_user_created
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  const insertPhoto = db.prepare(`
    INSERT INTO photos (
      id, album_id, src, caption, width, height, aspect_ratio, camera, location, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTag = db.prepare(`
    INSERT OR IGNORE INTO album_tags (album_id, tag) VALUES (?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const album of INITIAL_ALBUMS) {
      insertAlbum.run(
        album.id,
        album.slug,
        album.title,
        album.description,
        album.coverImage,
        album.category,
        album.creator.name,
        album.creator.handle,
        album.creator.verified ? 1 : 0,
        album.views,
        album.likes,
        album.rating,
        album.publishedAt,
        album.featured ? 1 : 0
      );

      album.photos.forEach((photo, idx) => {
        insertPhoto.run(
          photo.id,
          album.id,
          photo.src,
          photo.caption,
          photo.width,
          photo.height,
          photo.aspectRatio,
          photo.camera ?? null,
          photo.location ?? null,
          idx
        );
      });

      for (const tag of album.tags) {
        insertTag.run(album.id, tag);
      }
    }
    db.exec('COMMIT');
    console.log(`[seed] Seeded ${INITIAL_ALBUMS.length} Arabic gallery albums into SQLite.`);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
