import crypto from 'node:crypto';
import {
  db,
  generateUniqueAlbumSlug,
  rebuildAllAlbumFts,
  recordAlbumSlugRedirect,
  removeAlbumFts,
  syncAlbumFts,
} from './db';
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
  photo_count?: number;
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

interface AlbumCategoryRow {
  album_id: string;
  category: string;
}

interface AlbumPersonRow {
  album_id: string;
  name: string;
}

function normalizeCategoryList(
  categories?: string[] | string,
  fallbackCategory?: string
): string[] {
  const rawList: string[] = [];
  const pushSplit = (val: string) => {
    for (const part of val.split(/[,،\n]+/)) {
      const clean = part.trim();
      if (clean) rawList.push(clean);
    }
  };
  if (Array.isArray(categories)) {
    for (const c of categories) {
      if (typeof c === 'string') pushSplit(c);
    }
  } else if (typeof categories === 'string') {
    pushSplit(categories);
  }
  if (rawList.length === 0 && typeof fallbackCategory === 'string') {
    pushSplit(fallbackCategory);
  }
  const unique = Array.from(new Set(rawList));
  return unique.length > 0 ? unique : ['عام'];
}

function syncAlbumCategories(albumId: string, categoryList: string[]): string[] {
  const clean = normalizeCategoryList(categoryList);
  db.prepare('DELETE FROM album_categories WHERE album_id = ?').run(albumId);
  const ensureCat = db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, 99)');
  const linkCat = db.prepare(
    'INSERT OR IGNORE INTO album_categories (album_id, category) VALUES (?, ?)'
  );
  for (const cat of clean) {
    ensureCat.run(cat);
    linkCat.run(albumId, cat);
  }
  return clean;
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

function buildFtsMatchQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .replace(/["'`*^():~{}\[\]\\/+-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

function hydrateAlbums(rows: AlbumRow[], mode: 'summary' | 'full' = 'full'): GalleryAlbum[] {
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');

  // In summary mode (catalog grids, admin tables, related albums), load at most 4 preview photos per album
  const photoRows =
    mode === 'summary'
      ? (db
          .prepare(
            `SELECT id, album_id, src, caption, width, height, aspect_ratio, camera, location
             FROM (
               SELECT id, album_id, src, caption, width, height, aspect_ratio, camera, location,
                      ROW_NUMBER() OVER (PARTITION BY album_id ORDER BY sort_order ASC) as rn
               FROM photos
               WHERE album_id IN (${placeholders})
             )
             WHERE rn <= 4`
          )
          .all(...ids) as unknown as PhotoRow[])
      : (db
          .prepare(
            `SELECT id, album_id, src, caption, width, height, aspect_ratio, camera, location
             FROM photos
             WHERE album_id IN (${placeholders})
             ORDER BY sort_order ASC`
          )
          .all(...ids) as unknown as PhotoRow[]);

  const tagRows = db
    .prepare(`SELECT album_id, tag FROM album_tags WHERE album_id IN (${placeholders})`)
    .all(...ids) as unknown as TagRow[];

  const categoryRows = db
    .prepare(`SELECT album_id, category FROM album_categories WHERE album_id IN (${placeholders})`)
    .all(...ids) as unknown as AlbumCategoryRow[];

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

  const categoriesByAlbum = new Map<string, string[]>();
  for (const c of categoryRows) {
    const list = categoriesByAlbum.get(c.album_id) ?? [];
    list.push(c.category);
    categoriesByAlbum.set(c.album_id, list);
  }

  const peopleByAlbum = new Map<string, string[]>();
  for (const row of personRows) {
    const list = peopleByAlbum.get(row.album_id) ?? [];
    list.push(row.name);
    peopleByAlbum.set(row.album_id, list);
  }

  return rows.map((r) => {
    const loadedPhotos = photosByAlbum.get(r.id) ?? [];
    const totalCount =
      typeof r.photo_count === 'number' && r.photo_count > 0
        ? r.photo_count
        : loadedPhotos.length;
    const rawCats = categoriesByAlbum.get(r.id) ?? [];
    const orderedCats =
      rawCats.length > 0
        ? [
            ...(r.category && rawCats.includes(r.category) ? [r.category] : []),
            ...rawCats.filter((c) => c !== r.category),
          ]
        : r.category
          ? [r.category]
          : [];
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      coverImage: r.cover_image,
      category: orderedCats[0] || r.category,
      categories: orderedCats,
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
      photoCount: totalCount,
      photos: loadedPhotos,
    };
  });
}

export interface ListAlbumsParams {
  q?: string;
  category?: string;
  tag?: string;
  person?: string;
  sort?: SortMode;
  featured?: boolean;
  minPhotos?: number;
  ids?: string[];
  page?: number;
  limit?: number;
  includeScheduled?: boolean;
  mode?: 'summary' | 'full';
}

export interface PaginatedAlbumsResult {
  albums: GalleryAlbum[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export function listAlbumsPaginated(params: ListAlbumsParams = {}): PaginatedAlbumsResult {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 24));
  const offset = (page - 1) * limit;
  const mode = params.mode ?? 'summary';

  const where: string[] = params.includeScheduled ? [] : [PUBLISHED_FILTER];
  const bindings: (string | number)[] = [];

  if (Array.isArray(params.ids)) {
    const cleanIds = params.ids.map((x) => x.trim()).filter(Boolean).slice(0, 200);
    if (cleanIds.length === 0) {
      return { albums: [], total: 0, page, limit, totalPages: 1, hasMore: false };
    }
    where.push(`a.id IN (${cleanIds.map(() => '?').join(',')})`);
    bindings.push(...cleanIds);
  }

  if (params.category) {
    where.push(
      '(a.category = ? OR EXISTS (SELECT 1 FROM album_categories ac WHERE ac.album_id = a.id AND ac.category = ?))'
    );
    bindings.push(params.category, params.category);
  }

  if (params.featured) {
    where.push('a.featured = 1');
  }

  if (typeof params.minPhotos === 'number' && params.minPhotos > 0) {
    where.push('a.photo_count >= ?');
    bindings.push(Math.floor(params.minPhotos));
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
    const rawQ = params.q.trim();
    const ftsQuery = buildFtsMatchQuery(rawQ);
    if (ftsQuery) {
      where.push('a.id IN (SELECT album_id FROM albums_fts WHERE albums_fts MATCH ?)');
      bindings.push(ftsQuery);
    } else {
      const pattern = `%${rawQ}%`;
      where.push(`(
        a.title LIKE ? OR
        a.description LIKE ? OR
        a.category LIKE ?
      )`);
      bindings.push(pattern, pattern, pattern);
    }
  }

  let orderBy = 'a.views DESC, a.likes DESC, a.created_at DESC';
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
  const total = (
    db
      .prepare(`SELECT COUNT(*) as c FROM albums a ${whereClause}`)
      .get(...bindings) as unknown as { c: number }
  ).c;

  const rows = db
    .prepare(`SELECT a.* FROM albums a ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...bindings, limit, offset) as unknown as AlbumRow[];

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    albums: hydrateAlbums(rows, mode),
    total,
    page,
    limit,
    totalPages,
    hasMore: offset + rows.length < total,
  };
}

export function listAlbums(params: ListAlbumsParams = {}): GalleryAlbum[] {
  return listAlbumsPaginated({ ...params, page: params.page ?? 1, limit: params.limit ?? 50 }).albums;
}

export function getAlbumById(id: string): GalleryAlbum | null {
  const row = db
    .prepare('SELECT * FROM albums WHERE id = ?')
    .get(id) as unknown as AlbumRow | undefined;
  return row ? hydrateAlbums([row], 'full')[0] ?? null : null;
}

export function getAlbumBySlug(
  slug: string,
  incrementView = true
): { album: GalleryAlbum; related: GalleryAlbum[] } | null {
  let row = db
    .prepare('SELECT * FROM albums WHERE slug = ?')
    .get(slug) as unknown as AlbumRow | undefined;

  // Transparently resolve legacy/old slugs via album_slug_redirects
  if (!row) {
    row = db
      .prepare(
        `SELECT a.* FROM album_slug_redirects r
         INNER JOIN albums a ON a.id = r.album_id
         WHERE r.old_slug = ?`
      )
      .get(slug) as unknown as AlbumRow | undefined;
  }

  if (!row) return null;

  if (incrementView) {
    db.prepare('UPDATE albums SET views = views + 1 WHERE id = ?').run(row.id);
    row.views += 1;
  }

  const [album] = hydrateAlbums([row], 'full');

  // SQL-scored related albums (zero full-table scan — scales to 50,000+ albums!)
  const relatedRows = db
    .prepare(
      `SELECT a.*, (
         (SELECT COUNT(*) FROM album_categories ac1
          INNER JOIN album_categories ac2 ON ac1.category = ac2.category
          WHERE ac1.album_id = a.id AND ac2.album_id = ?) * 3 +
         (SELECT COUNT(*) FROM album_people ap1
          INNER JOIN album_people ap2 ON ap1.person_id = ap2.person_id
          WHERE ap1.album_id = a.id AND ap2.album_id = ?) * 4 +
         (SELECT COUNT(*) FROM album_tags t1
          INNER JOIN album_tags t2 ON t1.tag = t2.tag
          WHERE t1.album_id = a.id AND t2.album_id = ?) * 2
       ) as rel_score
       FROM albums a
       WHERE a.id != ? AND ${PUBLISHED_FILTER}
       AND (
         EXISTS (
           SELECT 1 FROM album_categories ac1
           INNER JOIN album_categories ac2 ON ac1.category = ac2.category
           WHERE ac1.album_id = a.id AND ac2.album_id = ?
         )
         OR EXISTS (
           SELECT 1 FROM album_people ap1
           INNER JOIN album_people ap2 ON ap1.person_id = ap2.person_id
           WHERE ap1.album_id = a.id AND ap2.album_id = ?
         )
         OR EXISTS (
           SELECT 1 FROM album_tags t1
           INNER JOIN album_tags t2 ON t1.tag = t2.tag
           WHERE t1.album_id = a.id AND t2.album_id = ?
         )
       )
       ORDER BY rel_score DESC, a.views DESC
       LIMIT 5`
    )
    .all(row.id, row.id, row.id, row.id, row.id, row.id, row.id) as unknown as AlbumRow[];

  let finalRelated = relatedRows;
  if (finalRelated.length < 5) {
    const exclude = [row.id, ...finalRelated.map((r) => r.id)];
    const fillRows = db
      .prepare(
        `SELECT a.* FROM albums a
         WHERE a.id NOT IN (${exclude.map(() => '?').join(',')}) AND ${PUBLISHED_FILTER}
         ORDER BY a.views DESC
         LIMIT ?`
      )
      .all(...exclude, 5 - finalRelated.length) as unknown as AlbumRow[];
    finalRelated = [...finalRelated, ...fillRows];
  }

  return { album, related: hydrateAlbums(finalRelated, 'summary') };
}

export interface CreateAlbumInput {
  title: string;
  description: string;
  category?: string;
  categories?: string[];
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
  const slug = generateUniqueAlbumSlug(input.title.trim());
  const publishedAt =
    input.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(input.publishedAt.trim())
      ? input.publishedAt.trim()
      : new Date().toISOString().slice(0, 10);

  const coverImage =
    input.coverImage && input.coverImage.trim() ? input.coverImage.trim() : input.photos[0].src;
  const cleanCategories = normalizeCategoryList(input.categories, input.category);
  const primaryCategory = cleanCategories[0];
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
      primaryCategory,
      publishedAt,
      input.featured ? 1 : 0,
      input.sourceWebsite?.trim() || null,
      input.sourceUrl?.trim() || null
    );

    syncAlbumCategories(id, cleanCategories);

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

    syncAlbumFts(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as AlbumRow;
  return hydrateAlbums([created], 'full')[0];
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
  removeAlbumFts(id);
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

export interface PaginatedTagsResult {
  tags: { tag: string; count: number }[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export function listTagsPaginated(params: {
  q?: string;
  page?: number;
  limit?: number;
} = {}): PaginatedTagsResult {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(params.limit) || 40));
  const offset = (page - 1) * limit;
  const q = params.q?.trim();

  const where = q ? 'WHERE tag LIKE ?' : '';
  const bindings = q ? [`%${q}%`] : [];

  const total = (
    db
      .prepare(`SELECT COUNT(DISTINCT tag) as c FROM album_tags ${where}`)
      .get(...bindings) as unknown as { c: number }
  ).c;

  const tags = db
    .prepare(
      `SELECT tag, COUNT(*) as count
       FROM album_tags
       ${where}
       GROUP BY tag
       ORDER BY count DESC, tag ASC
       LIMIT ? OFFSET ?`
    )
    .all(...bindings, limit, offset) as unknown as { tag: string; count: number }[];

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { tags, total, page, limit, totalPages, hasMore: offset + tags.length < total };
}

export function getPopularTags(limit = 40): { tag: string; count: number }[] {
  return listTagsPaginated({ page: 1, limit }).tags;
}

export function getStats(): { albums: number; photos: number; tags: number; people: number } {
  const albums = (db.prepare('SELECT COUNT(*) as c FROM albums').get() as { c: number }).c;
  const photos = (db.prepare('SELECT COALESCE(SUM(photo_count), 0) as c FROM albums').get() as { c: number }).c;
  const tags = (db.prepare('SELECT COUNT(DISTINCT tag) as c FROM album_tags').get() as { c: number })
    .c;
  const people = (db.prepare('SELECT COUNT(*) as c FROM people').get() as { c: number }).c;
  return { albums, photos, tags, people };
}

// ===== People / Models / Actors =====
export interface PaginatedPeopleResult {
  people: PersonSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export function listPeoplePaginated(params: {
  q?: string;
  page?: number;
  limit?: number;
  onlyWithAlbums?: boolean;
} = {}): PaginatedPeopleResult {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 24));
  const offset = (page - 1) * limit;
  const q = params.q?.trim();

  const whereParts: string[] = [];
  const bindings: (string | number)[] = [];
  if (q) {
    whereParts.push('(p.name LIKE ? OR p.bio LIKE ?)');
    bindings.push(`%${q}%`, `%${q}%`);
  }
  if (params.onlyWithAlbums) {
    whereParts.push('EXISTS (SELECT 1 FROM album_people ap_ex WHERE ap_ex.person_id = p.id)');
  }
  const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  const total = (
    db
      .prepare(`SELECT COUNT(*) as c FROM people p ${whereClause}`)
      .get(...bindings) as unknown as { c: number }
  ).c;

  const rows = db
    .prepare(
      `SELECT
        p.id,
        p.name,
        p.bio,
        p.avatar,
        COUNT(DISTINCT a.id) as albumCount,
        COALESCE(SUM(a.photo_count), 0) as photoCount,
        COALESCE(SUM(a.views), 0) as totalViews,
        COALESCE(ROUND(AVG(a.rating)), 100) as avgRating
       FROM people p
       LEFT JOIN album_people ap ON ap.person_id = p.id
       LEFT JOIN albums a ON a.id = ap.album_id
       ${whereClause}
       GROUP BY p.id, p.name, p.bio, p.avatar
       ORDER BY albumCount DESC, totalViews DESC, p.name ASC
       LIMIT ? OFFSET ?`
    )
    .all(...bindings, limit, offset) as unknown as {
    id: number;
    name: string;
    bio: string;
    avatar: string;
    albumCount: number;
    photoCount: number;
    totalViews: number;
    avgRating: number;
  }[];

  // Single batch window query for up to 3 sample covers per person on this page (zero N+1!)
  const samplesByPerson = new Map<number, string[]>();
  if (rows.length > 0) {
    const personIds = rows.map((r) => r.id);
    const ph = personIds.map(() => '?').join(',');
    const sampleRows = db
      .prepare(
        `SELECT person_id, cover_image FROM (
           SELECT ap.person_id, a.cover_image,
                  ROW_NUMBER() OVER (PARTITION BY ap.person_id ORDER BY a.views DESC, a.created_at DESC) as rn
           FROM album_people ap
           INNER JOIN albums a ON a.id = ap.album_id
           WHERE ap.person_id IN (${ph})
         ) WHERE rn <= 3`
      )
      .all(...personIds) as unknown as { person_id: number; cover_image: string }[];

    for (const s of sampleRows) {
      const list = samplesByPerson.get(s.person_id) ?? [];
      list.push(s.cover_image);
      samplesByPerson.set(s.person_id, list);
    }
  }

  const people: PersonSummary[] = rows.map((r) => {
    const covers = samplesByPerson.get(r.id) ?? [];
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

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { people, total, page, limit, totalPages, hasMore: offset + people.length < total };
}

export function listPeople(limit = 50): PersonSummary[] {
  return listPeoplePaginated({ page: 1, limit }).people;
}

export function createPerson(name: string, bio = '', avatar = ''): PersonSummary {
  const trimmed = name.trim();
  const info = db
    .prepare('INSERT INTO people (name, bio, avatar) VALUES (?, ?, ?)')
    .run(trimmed, bio.trim(), avatar.trim());
  return {
    id: Number(info.lastInsertRowid),
    name: trimmed,
    bio: bio.trim(),
    avatar: avatar.trim(),
    albumCount: 0,
    photoCount: 0,
    totalViews: 0,
    avgRating: 100,
    samples: [],
  };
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
  if (nextName !== existing.name) {
    const affected = db
      .prepare('SELECT album_id FROM album_people WHERE person_id = ?')
      .all(id) as unknown as { album_id: string }[];
    for (const row of affected) syncAlbumFts(row.album_id);
  }
  return listPeoplePaginated({ q: nextName, limit: 50 }).people.find((p) => p.id === id) ?? null;
}

export function deletePerson(id: number): boolean {
  const affected = db
    .prepare('SELECT album_id FROM album_people WHERE person_id = ?')
    .all(id) as unknown as { album_id: string }[];
  const info = db.prepare('DELETE FROM people WHERE id = ?').run(id);
  for (const row of affected) syncAlbumFts(row.album_id);
  return Number(info.changes || 0) > 0;
}

// ===== Categories =====
export interface CategorySummary {
  id: number;
  name: string;
  albumCount: number;
  photoCount: number;
  totalViews: number;
  samples: string[];
}

export function listCategories(): CategorySummary[] {
  const rows = db
    .prepare(
      `SELECT
        c.id,
        c.name,
        COUNT(DISTINCT a.id) as albumCount,
        COALESCE(SUM(a.photo_count), 0) as photoCount,
        COALESCE(SUM(a.views), 0) as totalViews
       FROM categories c
       LEFT JOIN album_categories ac ON ac.category = c.name
       LEFT JOIN albums a ON a.id = ac.album_id
       GROUP BY c.id, c.name
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as unknown as Omit<CategorySummary, 'samples'>[];

  const sampleRows = db
    .prepare(
      `SELECT category, cover_image FROM (
         SELECT ac.category, a.cover_image,
                ROW_NUMBER() OVER (PARTITION BY ac.category ORDER BY a.views DESC, a.created_at DESC) as rn
         FROM album_categories ac
         INNER JOIN albums a ON a.id = ac.album_id
         WHERE ${PUBLISHED_FILTER}
       ) WHERE rn <= 3`
    )
    .all() as unknown as { category: string; cover_image: string }[];

  const samplesByCat = new Map<string, string[]>();
  for (const s of sampleRows) {
    const list = samplesByCat.get(s.category) ?? [];
    list.push(s.cover_image);
    samplesByCat.set(s.category, list);
  }

  return rows.map((r) => ({
    ...r,
    samples: samplesByCat.get(r.name) ?? [],
  }));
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
    const linkedAlbums = db
      .prepare('SELECT album_id FROM album_categories WHERE category = ?')
      .all(existing.name) as unknown as { album_id: string }[];
    const insertCat = db.prepare(
      'INSERT OR IGNORE INTO album_categories (album_id, category) VALUES (?, ?)'
    );
    for (const row of linkedAlbums) {
      insertCat.run(row.album_id, trimmed);
    }
    db.prepare('DELETE FROM album_categories WHERE category = ?').run(existing.name);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  rebuildAllAlbumFts();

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
    const affectedAlbums = db
      .prepare('SELECT DISTINCT album_id FROM album_categories WHERE category = ?')
      .all(existing.name) as unknown as { album_id: string }[];

    db.prepare('DELETE FROM album_categories WHERE category = ?').run(existing.name);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);

    const findRemaining = db.prepare(
      'SELECT category FROM album_categories WHERE album_id = ? LIMIT 1'
    );
    const linkFallback = db.prepare(
      'INSERT OR IGNORE INTO album_categories (album_id, category) VALUES (?, ?)'
    );
    const ensureFallback = db.prepare(
      'INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, 99)'
    );
    const setPrimary = db.prepare('UPDATE albums SET category = ? WHERE id = ?');

    for (const row of affectedAlbums) {
      const rem = findRemaining.get(row.album_id) as { category: string } | undefined;
      if (rem) {
        setPrimary.run(rem.category, row.album_id);
      } else {
        ensureFallback.run(fallback);
        linkFallback.run(row.album_id, fallback);
        setPrimary.run(fallback, row.album_id);
      }
    }
    db.prepare('UPDATE albums SET category = ? WHERE category = ?').run(fallback, existing.name);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  rebuildAllAlbumFts();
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
    for (const row of albumRows) syncAlbumFts(row.album_id);
    db.exec('COMMIT');
    return albumRows.length;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function deleteTag(tag: string): number {
  const affected = db
    .prepare('SELECT album_id FROM album_tags WHERE tag = ?')
    .all(tag) as unknown as { album_id: string }[];
  const info = db.prepare('DELETE FROM album_tags WHERE tag = ?').run(tag);
  for (const row of affected) syncAlbumFts(row.album_id);
  return Number(info.changes || 0);
}

export interface UpdateAlbumInput {
  title?: string;
  slug?: string;
  description?: string;
  category?: string;
  categories?: string[];
  people?: string[];
  tags?: string[];
  featured?: boolean;
  rating?: number;
  coverImage?: string;
  sourceWebsite?: string | null;
  sourceUrl?: string | null;
  photoCaptions?: Record<string, string>;
}

export function updateAlbum(id: string, input: UpdateAlbumInput): GalleryAlbum | null {
  const existing = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as
    | AlbumRow
    | undefined;
  if (!existing) return null;

  const title =
    typeof input.title === 'string' && input.title.trim() ? input.title.trim() : existing.title;
  const requestedSlug =
    typeof input.slug === 'string' && input.slug.trim() ? input.slug.trim() : null;
  const nextSlug =
    requestedSlug && requestedSlug !== existing.slug
      ? generateUniqueAlbumSlug(requestedSlug, id)
      : existing.slug;
  const description =
    typeof input.description === 'string' ? input.description.trim() : existing.description;
  const hasCategoriesUpdate =
    Array.isArray(input.categories) ||
    (typeof input.category === 'string' && Boolean(input.category.trim()));
  const nextCategories = hasCategoriesUpdate
    ? normalizeCategoryList(input.categories, input.category || existing.category)
    : null;
  const category = nextCategories ? nextCategories[0] : existing.category;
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
  const sourceWebsite =
    input.sourceWebsite !== undefined
      ? typeof input.sourceWebsite === 'string' && input.sourceWebsite.trim()
        ? input.sourceWebsite.trim()
        : null
      : (existing.source_website ?? null);
  const sourceUrl =
    input.sourceUrl !== undefined
      ? typeof input.sourceUrl === 'string' && input.sourceUrl.trim()
        ? input.sourceUrl.trim()
        : null
      : (existing.source_url ?? null);

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE albums
       SET title = ?, slug = ?, description = ?, category = ?, featured = ?, rating = ?, cover_image = ?,
           source_website = ?, source_url = ?
       WHERE id = ?`
    ).run(
      title,
      nextSlug,
      description,
      category,
      featured,
      rating,
      coverImage,
      sourceWebsite,
      sourceUrl,
      id
    );

    if (nextSlug !== existing.slug) {
      recordAlbumSlugRedirect(existing.slug, id, nextSlug);
    }

    if (nextCategories) {
      syncAlbumCategories(id, nextCategories);
    } else {
      db.prepare('INSERT OR IGNORE INTO categories (name, sort_order) VALUES (?, 99)').run(category);
    }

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

    syncAlbumFts(id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as unknown as AlbumRow;
  return hydrateAlbums([updated], 'full')[0];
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
        (SELECT COALESCE(SUM(photo_count), 0) FROM albums) as totalPhotos,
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
              photo_count as photoCount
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
      albumOfTheDay = hydrateAlbums([dailyRow], 'summary')[0] ?? null;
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

  // 4. Big Collections (uses indexed photo_count!)
  const bigRows = db
    .prepare(
      `SELECT a.*
       FROM albums a
       WHERE ${PUBLISHED_FILTER}
       ORDER BY a.photo_count DESC, a.views DESC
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

  const hydratedUpcoming = hydrateAlbums(upcomingRows, 'summary');
  const upcomingDrops: UpcomingDrop[] = upcomingRows.map((row, idx) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    people: hydratedUpcoming[idx]?.people ?? [],
    scheduledAt: row.scheduled_at,
    coverImage: row.cover_image,
  }));

  // 6. Popular People (paginated LIMIT 8)
  const popularPeople = listPeoplePaginated({ page: 1, limit: 8, onlyWithAlbums: true }).people;

  return {
    day: todayKey,
    albumOfTheDay,
    trending: hydrateAlbums(trendingRows, 'summary'),
    recentlyAdded: hydrateAlbums(recentRows, 'summary'),
    bigCollections: hydrateAlbums(bigRows, 'summary'),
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
      `(SELECT COUNT(*) FROM album_categories ac1
        INNER JOIN album_categories ac2 ON ac1.category = ac2.category
        WHERE ac1.album_id = a.id AND ac2.album_id IN (${seedPh})) * 2`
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
    items: hydrateAlbums(rows, 'summary'),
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
    `SELECT COUNT(DISTINCT a.id) as c
     FROM albums a
     INNER JOIN album_categories ac ON ac.album_id = a.id
     WHERE ac.category = ? AND ${PUBLISHED_FILTER}`
  );
  const catLatestStmt = db.prepare(
    `SELECT a.id, a.slug, a.title, a.cover_image as coverImage, a.published_at as publishedAt
     FROM albums a
     INNER JOIN album_categories ac ON ac.album_id = a.id
     WHERE ac.category = ? AND ${PUBLISHED_FILTER}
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
  const { albums } = listAlbumsPaginated({ sort: 'trending', page: 1, limit: 24, mode: 'summary' });
  if (albums.length === 0) return [];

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
        albumPhotoCount: album.photoCount ?? album.photos.length,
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
