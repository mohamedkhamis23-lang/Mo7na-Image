import crypto from 'node:crypto';
import { db } from './db';
import type {
  AlbumComment,
  AlbumReactions,
  DiscoverPayload,
  ExplorePhotoItem,
  FollowUpdateItem,
  GalleryAlbum,
  PersonSummary,
  PhotoItem,
  ReactionKey,
  SortMode,
  UpcomingDrop,
} from '../src/types';

const PUBLISHED_FILTER = "(a.scheduled_at IS NULL OR a.scheduled_at <= datetime('now'))";
const VALID_REACTIONS: ReactionKey[] = ['amazing', 'creative', 'quality', 'loved'];

interface AlbumRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  cover_image: string;
  category: string;
  views: number;
  likes: number;
  rating: number;
  published_at: string;
  featured: number;
  is_user_created: number;
  source_website?: string | null;
  source_url?: string | null;
}

interface PhotoRow {
  id: string;
  album_id: string;
  src: string;
  caption: string;
  width: number;
  height: number;
  aspect_ratio: 'portrait' | 'landscape' | 'square';
  camera: string | null;
  location: string | null;
}

interface TagRow {
  album_id: string;
  tag: string;
}

interface AlbumPersonRow {
  album_id: string;
  name: string;
}

function syncAlbumPeople(albumId: string, peopleNames: string[]): void {
  db.prepare('DELETE FROM album_people WHERE album_id = ?').run(albumId);
  const insertPerson = db.prepare('INSERT OR IGNORE INTO people (name) VALUES (?)');
  const findPerson = db.prepare('SELECT id FROM people WHERE name = ?');
  const linkPerson = db.prepare(
    'INSERT OR IGNORE INTO album_people (album_id, person_id) VALUES (?, ?)'
  );

  const uniqueNames = Array.from(
    new Set(peopleNames.map((n) => n.trim().replace(/^@+/, '')).filter(Boolean))
  );

  for (const name of uniqueNames) {
    insertPerson.run(name);
    const person = findPerson.get(name) as unknown as { id: number } | undefined;
    if (person) {
      linkPerson.run(albumId, person.id);
    }
  }
}

function hydrateAlbums(rows: AlbumRow[]): GalleryAlbum[] {
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  const photoRows = db
    .prepare(
      `SELECT id, album_id, src, caption, width, height, aspect_ratio, camera, location
       FROM photos
       WHERE album_id IN (${placeholders})
       ORDER BY sort_order ASC`
    )
    .all(...ids) as unknown as PhotoRow[];

  const tagRows = db
    .prepare(`SELECT album_id, tag FROM album_tags WHERE album_id IN (${placeholders})`)
    .all(...ids) as unknown as TagRow[];

  const personRows = db
    .prepare(
      `SELECT ap.album_id, p.name
       FROM album_people ap
       INNER JOIN people p ON p.id = ap.person_id
       WHERE ap.album_id IN (${placeholders})
       ORDER BY p.name ASC`
    )
    .all(...ids) as unknown as AlbumPersonRow[];

  const photosByAlbum = new Map<string, PhotoItem[]>();
  for (const p of photoRows) {
    const list = photosByAlbum.get(p.album_id) ?? [];
    list.push({
      id: p.id,
      src: p.src,
      caption: p.caption,
      width: p.width,
      height: p.height,
      aspectRatio: p.aspect_ratio,
      camera: p.camera ?? undefined,
      location: p.location ?? undefined,
    });
    photosByAlbum.set(p.album_id, list);
  }

  const tagsByAlbum = new Map<string, string[]>();
  for (const t of tagRows) {
    const list = tagsByAlbum.get(t.album_id) ?? [];
    list.push(t.tag);
    tagsByAlbum.set(t.album_id, list);
  }

  const peopleByAlbum = new Map<string, string[]>();
  for (const row of personRows) {
    const list = peopleByAlbum.get(row.album_id) ?? [];
    list.push(row.name);
    peopleByAlbum.set(row.album_id, list);
  }

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    coverImage: r.cover_image,
    category: r.category,
    tags: tagsByAlbum.get(r.id) ?? [],
    people: peopleByAlbum.get(r.id) ?? [],
    views: r.views,
    likes: r.likes,
    rating: r.rating,
    publishedAt: r.published_at,
    featured: Boolean(r.featured),
    isUserCreated: Boolean(r.is_user_created),
    sourceWebsite: r.source_website || undefined,
    sourceUrl: r.source_url || undefined,
    photos: photosByAlbum.get(r.id) ?? [],
  }));
}

export interface ListAlbumsParams {
  q?: string;
  category?: string;
  tag?: string;
  person?: string;
  sort?: SortMode;
}

export function listAlbums(params: ListAlbumsParams = {}): GalleryAlbum[] {
  const where: string[] = [PUBLISHED_FILTER];
  const bindings: (string | number)[] = [];

  if (params.category) {
    where.push('a.category = ?');
    bindings.push(params.category);
  }

  if (params.person) {
    where.push(
      `EXISTS (
        SELECT 1 FROM album_people ap
        INNER JOIN people p ON p.id = ap.person_id
        WHERE ap.album_id = a.id AND p.name = ?
      )`
    );
    bindings.push(params.person);
  }

  if (params.tag) {
    where.push('EXISTS (SELECT 1 FROM album_tags t WHERE t.album_id = a.id AND t.tag = ?)');
    bindings.push(params.tag);
  }

  if (params.q && params.q.trim()) {
    const pattern = `%${params.q.trim()}%`;
    where.push(`(
      a.title LIKE ? OR
      a.description LIKE ? OR
      a.category LIKE ? OR
      EXISTS (SELECT 1 FROM album_tags t WHERE t.album_id = a.id AND t.tag LIKE ?) OR
      EXISTS (
        SELECT 1 FROM album_people ap
        INNER JOIN people p ON p.id = ap.person_id
        WHERE ap.album_id = a.id AND p.name LIKE ?
      )
    )`);
    bindings.push(pattern, pattern, pattern, pattern, pattern);
  }

  let orderBy = 'a.views DESC, a.created_at DESC';
  switch (params.sort) {
    case 'newest':
      orderBy = 'a.published_at DESC, a.created_at DESC';
      break;
    case 'top-rated':
      orderBy = 'a.rating DESC, a.likes DESC';
      break;
    case 'trending':
      orderBy = 'a.featured DESC, a.likes DESC, a.views DESC';
      break;
    case 'popular':
    default:
      orderBy = 'a.views DESC, a.likes DESC';
      break;
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT a.* FROM albums a ${whereClause} ORDER BY ${orderBy}`)
    .all(...bindings) as unknown as AlbumRow[];

  return hydrateAlbums(rows);
}

export function getAlbumBySlug(
  slug: string,
  incrementView = true
): { album: GalleryAlbum; related: GalleryAlbum[] } | null {
  const row = db
    .prepare('SELECT * FROM albums WHERE slug = ?')
    .get(slug) as unknown as AlbumRow | undefined;

  if (!row) return null;

  if (incrementView) {
    db.prepare('UPDATE albums SET views = views + 1 WHERE id = ?').run(row.id);
    row.views += 1;
  }

  const [album] = hydrateAlbums([row]);

  const otherRows = db
    .prepare('SELECT * FROM albums WHERE id != ? ORDER BY views DESC')
    .all(row.id) as unknown as AlbumRow[];
  const others = hydrateAlbums(otherRows);

  const related = others
    .map((candidate) => {
      let score = 0;
      if (candidate.category === album.category) score += 3;
      for (const person of candidate.people) {
        if (album.people.includes(person)) score += 4;
      }
      for (const tag of candidate.tags) {
        if (album.tags.includes(tag)) score += 2;
      }
      return { album: candidate, score };
    })
    .sort((a, b) => b.score - a.score || b.album.views - a.album.views)
    .slice(0, 5)
    .map((entry) => entry.album);

  return { album, related };
}

export interface CreateAlbumInput {
  title: string;
  description: string;
  category: string;
  people: string[];
  tags: string[];
  featured?: boolean;
  publishedAt?: string;
  coverImage?: string;
  sourceWebsite?: string;
  sourceUrl?: string;
  photos: {
    src: string;
    caption: string;
    width?: number;
    height?: number;
    aspectRatio?: 'portrait' | 'landscape' | 'square';
    location?: string;
  }[];
}

export function createAlbum(input: CreateAlbumInput): GalleryAlbum {
  const now = Date.now();
  const id = `alb-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const slug = `album-${now}-${crypto.randomBytes(2).toString('hex')}`;
  const publishedAt =
    input.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.publishedAt.trim())
      ? input.publishedAt.trim()
      : new Date().toISOString().slice(0, 10);

  const coverImage =
    input.coverImage && input.coverImage.trim() ? input.coverImage.trim() : input.photos[0].src;
  const cleanTags = Array.from(
    new Set(input.tags.map((t) => t.trim().replace(/^#+/, '')).filter(Boolean))
  );

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO albums (
        id, slug, title, description, cover_image, category,
        creator_name, creator_handle, creator_verified,
        views, likes, rating, published_at, featured, is_user_created,
        source_website, source_url
      ) VALUES (?, ?, ?, ?, ?, ?, '', '', 0, 0, 0, 100, ?, ?, 1, ?, ?)`
    ).run(
      id,
      slug,
      input.title.trim(),
      input.description.trim(),
      coverImage,
      input.category,
      publishedAt,
      input.featured ? 1 : 0,
      input.sourceWebsite?.trim() || null,
      input.sourceUrl?.trim() || null
    );

    // Ensure category exists in categories table
    db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, 99)').run(
      input.category
    );

    const insertPhoto = db.prepare(
      `INSERT INTO photos (
        id, album_id, src, caption, width, height, aspect_ratio, camera, location, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    input.photos.forEach((photo, idx) => {
      const w = photo.width ?? 1600;
      const h = photo.height ?? 2000;
      const ratio =
        photo.aspectRatio ??
        (w > 0 && h > 0
          ? Math.abs(w - h) / Math.max(w, h) <= 0.08
            ? 'square'
            : w > h
              ? 'landscape'
              : 'portrait'
          : 'portrait');
      insertPhoto.run(
        `${id}-p${idx + 1}`,
        id,
        photo.src,
        typeof photo.caption === 'string' ? photo.caption.trim() : '',
        w,
        h,
        ratio,
        null,
        photo.location ?? null,
        idx
      );
    });

    const insertTag = db.prepare('INSERT OR IGNORE INTO album_tags (album_id, tag) VALUES (?, ?)');
    for (const tag of cleanTags) {
      insertTag.run(id, tag);
    }

    if (input.people.length > 0) {
      syncAlbumPeople(id, input.people);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as AlbumRow;
  return hydrateAlbums([created])[0];
}

export function deleteAlbum(id: string): { deleted: boolean; uploadPaths: string[] } {
  const existing = db
    .prepare('SELECT id, cover_image FROM albums WHERE id = ?')
    .get(id) as unknown as { id: string; cover_image: string } | undefined;
  if (!existing) {
    return { deleted: false, uploadPaths: [] };
  }

  const photoRows = db
    .prepare('SELECT src FROM photos WHERE album_id = ?')
    .all(id) as unknown as { src: string }[];

  const uploadSet = new Set<string>();
  for (const p of photoRows) {
    if (p.src.startsWith('/uploads/')) uploadSet.add(p.src);
  }
  if (existing.cover_image && existing.cover_image.startsWith('/uploads/')) {
    uploadSet.add(existing.cover_image);
  }

  db.prepare('DELETE FROM albums WHERE id = ?').run(id);
  return { deleted: true, uploadPaths: Array.from(uploadSet) };
}

export function toggleLikeAlbum(
  id: string,
  liked: boolean
): { id: string; likes: number; rating: number } | null {
  const row = db
    .prepare('SELECT id, likes, rating FROM albums WHERE id = ?')
    .get(id) as unknown as { id: string; likes: number; rating: number } | undefined;

  if (!row) return null;

  const nextLikes = Math.max(0, row.likes + (liked ? 1 : -1));
  const nextRating = liked ? Math.min(100, row.rating) : row.rating;

  db.prepare('UPDATE albums SET likes = ?, rating = ? WHERE id = ?').run(
    nextLikes,
    nextRating,
    id
  );

  return { id: row.id, likes: nextLikes, rating: nextRating };
}

export function getPopularTags(): { tag: string; count: number }[] {
  return db
    .prepare(
      `SELECT tag, COUNT(*) as count
       FROM album_tags
       GROUP BY tag
       ORDER BY count DESC, tag ASC`
    )
    .all() as unknown as { tag: string; count: number }[];
}

export function getStats(): { albums: number; photos: number; tags: number; people: number } {
  const albums = (db.prepare('SELECT COUNT(*) as c FROM albums').get() as { c: number }).c;
  const photos = (db.prepare('SELECT COUNT(*) as c FROM photos').get() as { c: number }).c;
  const tags = (db.prepare('SELECT COUNT(DISTINCT tag) as c FROM album_tags').get() as { c: number })
    .c;
  const people = (db.prepare('SELECT COUNT(*) as c FROM people').get() as { c: number }).c;
  return { albums, photos, tags, people };
}

// ===== People / Models / Actors =====
export function listPeople(): PersonSummary[] {
  const rows = db
    .prepare(
      `SELECT
        p.id,
        p.name,
        p.bio,
        p.avatar,
        COUNT(DISTINCT a.id) as albumCount,
        (SELECT COUNT(*) FROM photos ph INNER JOIN album_people ap2 ON ap2.album_id = ph.album_id WHERE ap2.person_id = p.id) as photoCount,
        COALESCE(SUM(a.views), 0) as totalViews,
        COALESCE(ROUND(AVG(a.rating)), 100) as avgRating
       FROM people p
       LEFT JOIN album_people ap ON ap.person_id = p.id
       LEFT JOIN albums a ON a.id = ap.album_id
       GROUP BY p.id, p.name, p.bio, p.avatar
       ORDER BY albumCount DESC, totalViews DESC, p.name ASC`
    )
    .all() as unknown as {
    id: number;
    name: string;
    bio: string;
    avatar: string;
    albumCount: number;
    photoCount: number;
    totalViews: number;
    avgRating: number;
  }[];

  const sampleStmt = db.prepare(
    `SELECT a.cover_image as coverImage
     FROM albums a
     INNER JOIN album_people ap ON ap.album_id = a.id
     WHERE ap.person_id = ?
     ORDER BY a.views DESC, a.created_at DESC
     LIMIT 3`
  );

  return rows.map((r) => {
    const covers = (sampleStmt.all(r.id) as unknown as { coverImage: string }[]).map(
      (x) => x.coverImage
    );
    return {
      id: r.id,
      name: r.name,
      bio: r.bio || '',
      avatar: r.avatar || covers[0] || '',
      albumCount: r.albumCount,
      photoCount: r.photoCount,
      totalViews: r.totalViews,
      avgRating: r.avgRating,
      samples: covers,
    };
  });
}

export function createPerson(name: string, bio = '', avatar = ''): PersonSummary {
  const trimmed = name.trim();
  db.prepare('INSERT INTO people (name, bio, avatar) VALUES (?, ?, ?)').run(
    trimmed,
    bio.trim(),
    avatar.trim()
  );
  return listPeople().find((p) => p.name === trimmed)!;
}

export function updatePerson(
  id: number,
  input: { name?: string; bio?: string; avatar?: string }
): PersonSummary | null {
  const existing = db
    .prepare('SELECT id, name, bio, avatar FROM people WHERE id = ?')
    .get(id) as unknown as { id: number; name: string; bio: string; avatar: string } | undefined;
  if (!existing) return null;

  const nextName =
    typeof input.name === 'string' && input.name.trim() ? input.name.trim() : existing.name;
  const nextBio = typeof input.bio === 'string' ? input.bio.trim() : existing.bio;
  const nextAvatar = typeof input.avatar === 'string' ? input.avatar.trim() : existing.avatar;

  db.prepare('UPDATE people SET name = ?, bio = ?, avatar = ? WHERE id = ?').run(
    nextName,
    nextBio,
    nextAvatar,
    id
  );
  return listPeople().find((p) => p.id === id) ?? null;
}

export function deletePerson(id: number): boolean {
  const info = db.prepare('DELETE FROM people WHERE id = ?').run(id);
  return Number(info.changes || 0) > 0;
}

// ===== Categories =====
export interface CategorySummary {
  id: number;
  name: string;
  albumCount: number;
  photoCount: number;
  totalViews: number;
}

export function listCategories(): CategorySummary[] {
  return db
    .prepare(
      `SELECT
        c.id,
        c.name,
        COUNT(DISTINCT a.id) as albumCount,
        (SELECT COUNT(*) FROM photos p INNER JOIN albums a2 ON a2.id = p.album_id WHERE a2.category = c.name) as photoCount,
        COALESCE(SUM(a.views), 0) as totalViews
       FROM categories c
       LEFT JOIN albums a ON a.category = c.name
       GROUP BY c.id, c.name
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as unknown as CategorySummary[];
}

export function createCategory(name: string): CategorySummary {
  const trimmed = name.trim();
  const maxOrder = (
    db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM categories').get() as { m: number }
  ).m;
  db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(trimmed, maxOrder + 1);
  return listCategories().find((c) => c.name === trimmed)!;
}

export function renameCategory(id: number, newName: string): CategorySummary | null {
  const existing = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id) as unknown as
    | { id: number; name: string }
    | undefined;
  if (!existing) return null;
  const trimmed = newName.trim();

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(trimmed, id);
    db.prepare('UPDATE albums SET category = ? WHERE category = ?').run(trimmed, existing.name);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return listCategories().find((c) => c.id === id) ?? null;
}

export function deleteCategory(id: number, fallbackCategory?: string): boolean {
  const existing = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id) as unknown as
    | { id: number; name: string }
    | undefined;
  if (!existing) return false;

  const fallback =
    fallbackCategory ||
    (
      db
        .prepare('SELECT name FROM categories WHERE id != ? ORDER BY sort_order ASC LIMIT 1')
        .get(id) as { name: string } | undefined
    )?.name ||
    'عام';

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE albums SET category = ? WHERE category = ?').run(fallback, existing.name);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return true;
}

export function renameTag(oldTag: string, newTag: string): number {
  const cleanNew = newTag.trim().replace(/^#+/, '');
  if (!cleanNew || cleanNew === oldTag) return 0;

  db.exec('BEGIN');
  try {
    const albumRows = db
      .prepare('SELECT album_id FROM album_tags WHERE tag = ?')
      .all(oldTag) as unknown as { album_id: string }[];

    const insert = db.prepare('INSERT OR IGNORE INTO album_tags (album_id, tag) VALUES (?, ?)');
    for (const row of albumRows) {
      insert.run(row.album_id, cleanNew);
    }
    db.prepare('DELETE FROM album_tags WHERE tag = ?').run(oldTag);
    db.exec('COMMIT');
    return albumRows.length;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function deleteTag(tag: string): number {
  const info = db.prepare('DELETE FROM album_tags WHERE tag = ?').run(tag);
  return Number(info.changes || 0);
}

export interface UpdateAlbumInput {
  title?: string;
  description?: string;
  category?: string;
  people?: string[];
  tags?: string[];
  featured?: boolean;
  rating?: number;
  coverImage?: string;
  photoCaptions?: Record<string, string>;
}

export function updateAlbum(id: string, input: UpdateAlbumInput): GalleryAlbum | null {
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as
    | AlbumRow
    | undefined;
  if (!existing) return null;

  const title =
    typeof input.title === 'string' && input.title.trim() ? input.title.trim() : existing.title;
  const description =
    typeof input.description === 'string' ? input.description.trim() : existing.description;
  const category =
    typeof input.category === 'string' && input.category.trim()
      ? input.category.trim()
      : existing.category;
  const featured =
    typeof input.featured === 'boolean' ? (input.featured ? 1 : 0) : existing.featured;
  const rating =
    typeof input.rating === 'number' && Number.isFinite(input.rating)
      ? Math.min(100, Math.max(1, Math.round(input.rating)))
      : existing.rating;
  const coverImage =
    typeof input.coverImage === 'string' && input.coverImage.trim()
      ? input.coverImage.trim()
      : existing.cover_image;

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE albums
       SET title = ?, description = ?, category = ?, featured = ?, rating = ?, cover_image = ?
       WHERE id = ?`
    ).run(title, description, category, featured, rating, coverImage, id);

    db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, 99)').run(category);

    if (Array.isArray(input.tags)) {
      db.prepare('DELETE FROM album_tags WHERE album_id = ?').run(id);
      const insertTag = db.prepare('INSERT OR IGNORE INTO album_tags (album_id, tag) VALUES (?, ?)');
      for (const rawTag of input.tags) {
        const clean = rawTag.trim().replace(/^#+/, '');
        if (clean) insertTag.run(id, clean);
      }
    }

    if (Array.isArray(input.people)) {
      syncAlbumPeople(id, input.people);
    }

    if (input.photoCaptions && typeof input.photoCaptions === 'object') {
      const updateCaption = db.prepare(
        'UPDATE photos SET caption = ? WHERE id = ? AND album_id = ?'
      );
      for (const [photoId, rawCaption] of Object.entries(input.photoCaptions)) {
        if (typeof rawCaption === 'string') {
          updateCaption.run(rawCaption.trim(), photoId, id);
        }
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as AlbumRow;
  return hydrateAlbums([updated])[0];
}

export function addPhotosToAlbum(
  albumId: string,
  photos: { src: string; caption: string; location?: string }[]
): GalleryAlbum | null {
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId) as unknown as
    | AlbumRow
    | undefined;
  if (!existing) return null;

  const maxSort = (
    db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM photos WHERE album_id = ?')
      .get(albumId) as { m: number }
  ).m;

  const insertPhoto = db.prepare(
    `INSERT INTO photos (
      id, album_id, src, caption, width, height, aspect_ratio, camera, location, sort_order
    ) VALUES (?, ?, ?, ?, 1600, 2000, 'portrait', NULL, ?, ?)`
  );

  db.exec('BEGIN');
  try {
    const now = Date.now();
    photos.forEach((p, idx) => {
      insertPhoto.run(
        `${albumId}-add-${now}-${idx}`,
        albumId,
        p.src,
        p.caption || `${existing.title} — ${maxSort + idx + 2}`,
        p.location || null,
        maxSort + idx + 1
      );
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId) as unknown as AlbumRow;
  return hydrateAlbums([updated])[0];
}

export function deletePhotoFromAlbum(
  albumId: string,
  photoId: string
): { album: GalleryAlbum | null; deletedSrc: string | null } {
  const photo = db
    .prepare('SELECT id, src FROM photos WHERE id = ? AND album_id = ?')
    .get(photoId, albumId) as unknown as { id: string; src: string } | undefined;

  if (!photo) return { album: null, deletedSrc: null };

  const count = (
    db.prepare('SELECT COUNT(*) as c FROM photos WHERE album_id = ?').get(albumId) as { c: number }
  ).c;
  if (count <= 1) {
    throw new Error('لا يمكن حذف آخر صورة في الألبوم؛ يمكنك حذف الألبوم بالكامل بدلاً من ذلك.');
  }

  db.prepare('DELETE FROM photos WHERE id = ?').run(photoId);

  const albumRow = db
    .prepare('SELECT * FROM albums WHERE id = ?')
    .get(albumId) as unknown as AlbumRow;
  if (albumRow.cover_image === photo.src) {
    const first = db
      .prepare('SELECT src FROM photos WHERE album_id = ? ORDER BY sort_order ASC LIMIT 1')
      .get(albumId) as unknown as { src: string } | undefined;
    if (first) {
      db.prepare('UPDATE albums SET cover_image = ? WHERE id = ?').run(first.src, albumId);
      albumRow.cover_image = first.src;
    }
  }

  return {
    album: hydrateAlbums([albumRow])[0],
    deletedSrc: photo.src,
  };
}

export function getAdminOverview() {
  const totals = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM albums) as totalAlbums,
        (SELECT COUNT(*) FROM photos) as totalPhotos,
        (SELECT COALESCE(SUM(views), 0) FROM albums) as totalViews,
        (SELECT COALESCE(SUM(likes), 0) FROM albums) as totalLikes,
        (SELECT COUNT(*) FROM albums WHERE featured = 1) as featuredAlbums,
        (SELECT COUNT(*) FROM categories) as totalCategories,
        (SELECT COUNT(*) FROM people) as totalPeople,
        (SELECT COUNT(DISTINCT tag) FROM album_tags) as totalTags`
    )
    .get() as Record<string, number>;

  const topAlbums = db
    .prepare(
      `SELECT id, slug, title, cover_image as coverImage, category,
              views, likes, rating, featured, published_at as publishedAt,
              (SELECT COUNT(*) FROM photos p WHERE p.album_id = albums.id) as photoCount
       FROM albums
       ORDER BY views DESC, likes DESC
       LIMIT 6`
    )
    .all();

  const recentAuditLogs = db
    .prepare(
      `SELECT id, admin_username as adminUsername, action, target, details, created_at as createdAt
       FROM admin_audit_logs
       ORDER BY id DESC
       LIMIT 15`
    )
    .all();

  return {
    totals,
    categories: listCategories(),
    topAlbums,
    recentAuditLogs,
  };
}

// ===== Retention, Discovery & Engagement =====

let lastAnalyticsPruneDay = '';

export function recordAnalyticsEvent(
  eventType: string,
  albumId?: string | null,
  query = ''
): void {
  const safeType = ['pageview', 'album_view', 'album_like', 'reaction', 'search', 'explore_feed'].includes(
    eventType
  )
    ? eventType
    : 'pageview';
  const day = new Date().toISOString().slice(0, 10);
  try {
    db.prepare(
      `INSERT INTO analytics_events (event_type, album_id, query, day)
       VALUES (?, ?, ?, ?)`
    ).run(safeType, albumId || null, query.slice(0, 120), day);

    if (lastAnalyticsPruneDay !== day) {
      lastAnalyticsPruneDay = day;
      const cutoff = new Date(Date.now() - 90 * 24 * 3600_000).toISOString().slice(0, 10);
      db.prepare('DELETE FROM analytics_events WHERE day < ?').run(cutoff);
    }
  } catch {
    // never fail caller on analytics write error
  }
}

export function getDiscoverPayload(): DiscoverPayload {
  const todayKey = new Date().toISOString().slice(0, 10);

  // 1. Album of the Day (deterministic daily SHA-256 rotation at midnight)
  const countRow = db
    .prepare(`SELECT COUNT(*) as c FROM albums a WHERE ${PUBLISHED_FILTER}`)
    .get() as unknown as { c: number };

  let albumOfTheDay: GalleryAlbum | null = null;
  if (countRow.c > 0) {
    const hash = crypto.createHash('sha256').update(`marid-daily-${todayKey}`).digest();
    const dailyIndex = hash.readUInt32BE(0) % countRow.c;
    const dailyRow = db
      .prepare(
        `SELECT a.* FROM albums a
         WHERE ${PUBLISHED_FILTER}
         ORDER BY a.created_at ASC, a.id ASC
         LIMIT 1 OFFSET ?`
      )
      .get(dailyIndex) as unknown as AlbumRow | undefined;
    if (dailyRow) {
      albumOfTheDay = hydrateAlbums([dailyRow])[0] ?? null;
    }
  }

  // 2. Trending This Week (7-day analytics_events blended with likes & views)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600_000).toISOString().slice(0, 10);
  const trendingRows = db
    .prepare(
      `SELECT a.*, COALESCE(ev.recent_hits, 0) as recent_hits
       FROM albums a
       LEFT JOIN (
         SELECT album_id, COUNT(*) as recent_hits
         FROM analytics_events
         WHERE album_id IS NOT NULL AND day >= ?
         GROUP BY album_id
       ) ev ON ev.album_id = a.id
       WHERE ${PUBLISHED_FILTER}
       ORDER BY (COALESCE(ev.recent_hits, 0) * 10 + a.likes * 4 + a.views) DESC, a.created_at DESC
       LIMIT 8`
    )
    .all(sevenDaysAgo) as unknown as AlbumRow[];

  // 3. Recently Added
  const recentRows = db
    .prepare(
      `SELECT a.* FROM albums a
       WHERE ${PUBLISHED_FILTER}
       ORDER BY a.published_at DESC, a.created_at DESC
       LIMIT 8`
    )
    .all() as unknown as AlbumRow[];

  // 4. Big Collections (most photos)
  const bigRows = db
    .prepare(
      `SELECT a.*, (SELECT COUNT(*) FROM photos p WHERE p.album_id = a.id) as photo_cnt
       FROM albums a
       WHERE ${PUBLISHED_FILTER}
       ORDER BY photo_cnt DESC, a.views DESC
       LIMIT 8`
    )
    .all() as unknown as AlbumRow[];

  // 5. Upcoming Scheduled Drops (future scheduled_at)
  const upcomingRows = db
    .prepare(
      `SELECT a.* FROM albums a
       WHERE a.scheduled_at IS NOT NULL AND a.scheduled_at > datetime('now')
       ORDER BY a.scheduled_at ASC
       LIMIT 4`
    )
    .all() as unknown as (AlbumRow & { scheduled_at: string })[];

  const hydratedUpcoming = hydrateAlbums(upcomingRows);
  const upcomingDrops: UpcomingDrop[] = upcomingRows.map((row, idx) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    people: hydratedUpcoming[idx]?.people ?? [],
    scheduledAt: row.scheduled_at,
    coverImage: row.cover_image,
  }));

  // 6. Popular People
  const popularPeople = listPeople()
    .filter((p) => p.albumCount > 0)
    .slice(0, 8);

  return {
    day: todayKey,
    albumOfTheDay,
    trending: hydrateAlbums(trendingRows),
    recentlyAdded: hydrateAlbums(recentRows),
    bigCollections: hydrateAlbums(bigRows),
    upcomingDrops,
    popularPeople,
  };
}

export function getPersonalizedRecommendations(input: {
  seedAlbumIds: string[];
  excludeIds: string[];
  people: string[];
  limit?: number;
}): { items: GalleryAlbum[]; reasonAlbumTitle: string | null } {
  const seedIds = input.seedAlbumIds.filter(Boolean).slice(0, 20);
  const excludeIds = Array.from(new Set([...seedIds, ...input.excludeIds.filter(Boolean)])).slice(
    0,
    80
  );
  const peopleNames = input.people.map((p) => p.trim()).filter(Boolean).slice(0, 15);
  const limit = Math.min(12, Math.max(1, Number(input.limit) || 8));

  if (seedIds.length === 0 && peopleNames.length === 0) {
    return { items: [], reasonAlbumTitle: null };
  }

  let reasonAlbumTitle: string | null = null;
  if (seedIds.length > 0) {
    const firstSeed = db
      .prepare('SELECT title FROM albums WHERE id = ? LIMIT 1')
      .get(seedIds[0]) as unknown as { title: string } | undefined;
    reasonAlbumTitle = firstSeed?.title ?? null;
  }

  const scoreParts: string[] = [];
  const scoreParams: (string | number)[] = [];

  if (seedIds.length > 0) {
    const seedPh = seedIds.map(() => '?').join(',');
    scoreParts.push(
      `(SELECT COUNT(*) FROM album_people ap1
        INNER JOIN album_people ap2 ON ap1.person_id = ap2.person_id
        WHERE ap1.album_id = a.id AND ap2.album_id IN (${seedPh})) * 6`
    );
    scoreParams.push(...seedIds);

    scoreParts.push(
      `(SELECT COUNT(*) FROM album_tags t1
        INNER JOIN album_tags t2 ON t1.tag = t2.tag
        WHERE t1.album_id = a.id AND t2.album_id IN (${seedPh})) * 4`
    );
    scoreParams.push(...seedIds);

    scoreParts.push(
      `(CASE WHEN a.category IN (SELECT DISTINCT category FROM albums WHERE id IN (${seedPh})) THEN 2 ELSE 0 END)`
    );
    scoreParams.push(...seedIds);
  }

  if (peopleNames.length > 0) {
    const peoplePh = peopleNames.map(() => '?').join(',');
    scoreParts.push(
      `(SELECT COUNT(*) FROM album_people ap
        INNER JOIN people p ON p.id = ap.person_id
        WHERE ap.album_id = a.id AND p.name IN (${peoplePh})) * 6`
    );
    scoreParams.push(...peopleNames);
  }

  const whereParts: string[] = [PUBLISHED_FILTER];
  const whereParams: (string | number)[] = [];
  if (excludeIds.length > 0) {
    whereParts.push(`a.id NOT IN (${excludeIds.map(() => '?').join(',')})`);
    whereParams.push(...excludeIds);
  }

  const scoreExpr = scoreParts.join(' + ');
  const rows = db
    .prepare(
      `SELECT a.*, (${scoreExpr}) as match_score
       FROM albums a
       WHERE ${whereParts.join(' AND ')}
       ORDER BY match_score DESC, a.likes DESC, a.views DESC
       LIMIT ?`
    )
    .all(...scoreParams, ...whereParams, limit) as unknown as (AlbumRow & {
    match_score: number;
  })[];

  const hasMatch = rows.some((r) => r.match_score > 0);
  return {
    items: hydrateAlbums(rows),
    reasonAlbumTitle: hasMatch ? reasonAlbumTitle : null,
  };
}

export function getRandomAlbum(excludeId?: string): GalleryAlbum | null {
  const where = excludeId ? `${PUBLISHED_FILTER} AND a.id != ?` : PUBLISHED_FILTER;
  const params = excludeId ? [excludeId] : [];

  const countRow = db
    .prepare(`SELECT COUNT(*) as c FROM albums a WHERE ${where}`)
    .get(...params) as unknown as { c: number };

  if (countRow.c === 0) {
    if (excludeId) return getRandomAlbum(undefined);
    return null;
  }

  const offset = Math.floor(Math.random() * countRow.c);
  const row = db
    .prepare(`SELECT a.* FROM albums a WHERE ${where} LIMIT 1 OFFSET ?`)
    .get(...params, offset) as unknown as AlbumRow | undefined;

  return row ? hydrateAlbums([row])[0] ?? null : null;
}

export function getFollowedUpdates(input: {
  people: string[];
  categories: string[];
}): FollowUpdateItem[] {
  const items: FollowUpdateItem[] = [];
  const people = Array.from(new Set(input.people.map((x) => x.trim()).filter(Boolean))).slice(0, 40);
  const categories = Array.from(
    new Set(input.categories.map((x) => x.trim()).filter(Boolean))
  ).slice(0, 30);

  const personCountStmt = db.prepare(
    `SELECT COUNT(DISTINCT a.id) as c
     FROM albums a
     INNER JOIN album_people ap ON ap.album_id = a.id
     INNER JOIN people p ON p.id = ap.person_id
     WHERE p.name = ? AND ${PUBLISHED_FILTER}`
  );
  const personLatestStmt = db.prepare(
    `SELECT a.id, a.slug, a.title, a.cover_image as coverImage, a.published_at as publishedAt
     FROM albums a
     INNER JOIN album_people ap ON ap.album_id = a.id
     INNER JOIN people p ON p.id = ap.person_id
     WHERE p.name = ? AND ${PUBLISHED_FILTER}
     ORDER BY a.published_at DESC, a.created_at DESC
     LIMIT 1`
  );

  for (const name of people) {
    const cnt = (personCountStmt.get(name) as unknown as { c: number })?.c ?? 0;
    const latest = personLatestStmt.get(name) as unknown as
      | { id: string; slug: string; title: string; coverImage: string; publishedAt: string }
      | undefined;
    items.push({
      kind: 'person',
      name,
      albumCount: cnt,
      latestAlbum: latest,
    });
  }

  const catCountStmt = db.prepare(
    `SELECT COUNT(*) as c FROM albums a WHERE a.category = ? AND ${PUBLISHED_FILTER}`
  );
  const catLatestStmt = db.prepare(
    `SELECT a.id, a.slug, a.title, a.cover_image as coverImage, a.published_at as publishedAt
     FROM albums a
     WHERE a.category = ? AND ${PUBLISHED_FILTER}
     ORDER BY a.published_at DESC, a.created_at DESC
     LIMIT 1`
  );

  for (const name of categories) {
    const cnt = (catCountStmt.get(name) as unknown as { c: number })?.c ?? 0;
    const latest = catLatestStmt.get(name) as unknown as
      | { id: string; slug: string; title: string; coverImage: string; publishedAt: string }
      | undefined;
    items.push({
      kind: 'category',
      name,
      albumCount: cnt,
      latestAlbum: latest,
    });
  }

  return items;
}

export function getExplorePhotos(limit = 40): ExplorePhotoItem[] {
  const safeLimit = Math.min(80, Math.max(10, limit));
  const albums = listAlbums({ sort: 'trending' });
  if (albums.length === 0) return [];

  // Interleave photos across albums so every swipe feels fresh and diverse
  const result: ExplorePhotoItem[] = [];
  const maxDepth = Math.max(...albums.map((a) => a.photos.length));

  for (let depth = 0; depth < maxDepth && result.length < safeLimit; depth++) {
    for (const album of albums) {
      if (result.length >= safeLimit) break;
      const photo = album.photos[depth];
      if (!photo) continue;
      result.push({
        photo,
        albumId: album.id,
        albumSlug: album.slug,
        albumTitle: album.title,
        albumCategory: album.category,
        albumPhotoCount: album.photos.length,
        photoIndex: depth,
        people: album.people,
      });
    }
  }

  return result;
}

export function getAlbumReactions(albumId: string): AlbumReactions {
  const base: AlbumReactions = { amazing: 0, creative: 0, quality: 0, loved: 0 };
  const rows = db
    .prepare('SELECT reaction, count FROM album_reactions WHERE album_id = ?')
    .all(albumId) as unknown as { reaction: string; count: number }[];
  for (const r of rows) {
    if ((VALID_REACTIONS as string[]).includes(r.reaction)) {
      base[r.reaction as ReactionKey] = Math.max(0, Number(r.count) || 0);
    }
  }
  return base;
}

export function toggleAlbumReaction(
  albumId: string,
  reaction: ReactionKey,
  action: 'add' | 'remove'
): AlbumReactions | null {
  const exists = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId);
  if (!exists) return null;

  if (!(VALID_REACTIONS as string[]).includes(reaction)) {
    return getAlbumReactions(albumId);
  }

  const delta = action === 'remove' ? -1 : 1;
  db.prepare(
    `INSERT INTO album_reactions (album_id, reaction, count)
     VALUES (?, ?, ?)
     ON CONFLICT(album_id, reaction)
     DO UPDATE SET count = MAX(0, count + ?)`
  ).run(albumId, reaction, Math.max(0, delta), delta);

  if (action === 'add') {
    recordAnalyticsEvent('reaction', albumId);
  }

  return getAlbumReactions(albumId);
}

export function getAlbumComments(albumId: string): AlbumComment[] {
  return db
    .prepare(
      `SELECT id, album_id as albumId, author, content, created_at as createdAt
       FROM album_comments
       WHERE album_id = ?
       ORDER BY id DESC
       LIMIT 60`
    )
    .all(albumId) as unknown as AlbumComment[];
}

export function addAlbumComment(
  albumId: string,
  author: string,
  content: string
): AlbumComment | null {
  const exists = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId);
  if (!exists) return null;

  const cleanAuthor = (author || '').trim().slice(0, 48) || 'زائر';
  const cleanContent = content.trim().slice(0, 600);
  if (cleanContent.length < 2) {
    throw new Error('يرجى كتابة تعليق لا يقل عن حرفين.');
  }

  const info = db
    .prepare('INSERT INTO album_comments (album_id, author, content) VALUES (?, ?, ?)')
    .run(albumId, cleanAuthor, cleanContent);

  const row = db
    .prepare(
      `SELECT id, album_id as albumId, author, content, created_at as createdAt
       FROM album_comments WHERE id = ?`
    )
    .get(Number(info.lastInsertRowid)) as unknown as AlbumComment;

  return row;
}

export function deleteAlbumComment(commentId: number): boolean {
  const info = db.prepare('DELETE FROM album_comments WHERE id = ?').run(commentId);
  return Number(info.changes || 0) > 0;
}
