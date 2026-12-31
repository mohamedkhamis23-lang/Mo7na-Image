import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import {
  AuthedRequest,
  createSession,
  getSiteSettings,
  hashPassword,
  requireAdmin,
  updateSiteSettings,
  verifyPassword,
} from './auth';
import { db, DB_PATH, logAdminAction, UPLOADS_DIR } from './db';
import {
  getIndexNowStatus,
  regenerateIndexNowKey,
  submitAllSiteUrlsToIndexNow,
  submitIndexNowUrls,
} from './indexnow';
import {
  addPhotosToAlbum,
  createAlbum,
  createCategory,
  createPerson,
  deleteAlbum,
  deleteCategory,
  deletePerson,
  deletePhotoFromAlbum,
  deleteTag,
  getAdminOverview,
  getAlbumById,
  listAlbumsPaginated,
  listCategories,
  listPeoplePaginated,
  listTagsPaginated,
  renameCategory,
  renameTag,
  updateAlbum,
  updatePerson,
} from './repository';
import { importerImageProxyRouter, importerRouter } from './importer-routes';
import type { SortMode } from '../src/types';

export const adminRouter = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(ext)
      ? ext
      : '.jpg';
    cb(null, `img-${Date.now()}-${Math.random().toString(36).slice(2, 9)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 50 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('يُسمح برفع ملفات الصور فقط.'));
  },
});

function parseCommaList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

// ===== Auth Endpoints =====
adminRouter.post('/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
    return;
  }

  const user = db
    .prepare(
      'SELECT id, username, display_name as displayName, password_hash FROM admin_users WHERE username = ?'
    )
    .get(username) as unknown as
    | { id: number; username: string; displayName: string; password_hash: string }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    return;
  }

  const session = createSession(user.id);
  logAdminAction(user.username, 'تسجيل دخول', 'لوحة الإدارة');
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: { id: user.id, username: user.username, displayName: user.displayName },
  });
});

adminRouter.post('/logout', requireAdmin, (req: AuthedRequest, res) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  if (token) {
    db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
  }
  logAdminAction(req.adminUser!.username, 'تسجيل خروج', 'لوحة الإدارة');
  res.json({ ok: true });
});

adminRouter.get('/me', requireAdmin, (req: AuthedRequest, res) => {
  res.json({ user: req.adminUser });
});

adminRouter.post('/change-password', requireAdmin, (req: AuthedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف' });
    return;
  }

  const user = db
    .prepare('SELECT id, password_hash FROM admin_users WHERE id = ?')
    .get(req.adminUser!.id) as unknown as { id: number; password_hash: string };

  if (!verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    return;
  }

  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    user.id
  );
  logAdminAction(req.adminUser!.username, 'تغيير كلمة المرور', 'إعدادات الأمان');
  res.json({ ok: true });
});

// Image preview proxy (handles its own Bearer or query-token session validation for <img> tags)
adminRouter.use('/import', importerImageProxyRouter);

// Protect all subsequent admin routes
adminRouter.use(requireAdmin);

// ===== Image Article Importer (fngml.com) =====
adminRouter.use('/import', importerRouter);

// Cached uploads directory listing (avoids blocking event loop with 100k+ files on disk)
let cachedUploadNames: { names: string[]; at: number } | null = null;
let cachedStorageStats: { uploadFilesCount: number; uploadBytes: number; at: number } | null = null;

function invalidateMediaCache(): void {
  cachedUploadNames = null;
  cachedStorageStats = null;
}

function getUploadFileNames(): string[] {
  const now = Date.now();
  if (cachedUploadNames && now - cachedUploadNames.at < 15_000) {
    return cachedUploadNames.names;
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    cachedUploadNames = { names: [], at: now };
    return [];
  }
  // Newest-first by filename timestamp (img-<ts>-...) without stat'ing 100k files!
  const names = fs
    .readdirSync(UPLOADS_DIR)
    .filter((n) => !n.startsWith('.'))
    .sort((a, b) => b.localeCompare(a));
  cachedUploadNames = { names, at: now };
  return names;
}

function getCachedStorageStats(): { uploadFilesCount: number; uploadBytes: number } {
  const now = Date.now();
  if (cachedStorageStats && now - cachedStorageStats.at < 60_000) {
    return {
      uploadFilesCount: cachedStorageStats.uploadFilesCount,
      uploadBytes: cachedStorageStats.uploadBytes,
    };
  }
  const names = getUploadFileNames();
  let uploadBytes = 0;
  // Cap synchronous stat pass at 15,000 files to guarantee snappy overview latency
  const sampleLimit = Math.min(names.length, 15_000);
  for (let i = 0; i < sampleLimit; i++) {
    try {
      const stat = fs.statSync(path.join(UPLOADS_DIR, names[i]));
      if (stat.isFile()) uploadBytes += stat.size;
    } catch {
      // ignore missing file during concurrent delete
    }
  }
  if (names.length > sampleLimit && sampleLimit > 0) {
    uploadBytes = Math.round((uploadBytes / sampleLimit) * names.length);
  }
  cachedStorageStats = { uploadFilesCount: names.length, uploadBytes, at: now };
  return { uploadFilesCount: names.length, uploadBytes };
}

// ===== 1. Overview & Diagnostics =====
adminRouter.get('/overview', (_req, res) => {
  const overview = getAdminOverview();
  const { uploadFilesCount, uploadBytes } = getCachedStorageStats();
  const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;

  res.json({
    ...overview,
    storage: {
      uploadFilesCount,
      uploadBytes,
      dbSizeBytes,
      dbPath: DB_PATH,
    },
    settings: getSiteSettings(),
    indexNow: getIndexNowStatus(),
  });
});

// ===== 2. Albums Management (Paginated Admin-Only Upload & CRUD) =====
adminRouter.get('/albums', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category =
    typeof req.query.category === 'string' && req.query.category !== 'all'
      ? req.query.category
      : undefined;
  const person = typeof req.query.person === 'string' ? req.query.person : undefined;
  const sort = typeof req.query.sort === 'string' ? (req.query.sort as SortMode) : 'newest';
  const featured = req.query.featured === 'true';
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 25;

  const result = listAlbumsPaginated({
    q,
    category,
    person,
    sort,
    featured,
    page,
    limit,
    includeScheduled: true,
    mode: 'summary',
  });
  res.json(result);
});

adminRouter.get('/albums/:id', (req, res) => {
  const album = getAlbumById(String(req.params.id));
  if (!album) {
    res.status(404).json({ error: 'الألبوم غير موجود.' });
    return;
  }
  res.json({ album });
});

adminRouter.post('/albums', upload.array('photos', 50), (req: AuthedRequest, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  const category = typeof req.body.category === 'string' ? req.body.category.trim() : 'عام';
  const categories =
    req.body.categories !== undefined ? parseCommaList(req.body.categories) : parseCommaList(category);
  const people = parseCommaList(req.body.people);
  const tags =
    typeof req.body.tags === 'string'
      ? req.body.tags
          .split(/[,،\s#]+/)
          .map((t: string) => t.trim())
          .filter(Boolean)
      : [];
  const featured = req.body.featured === 'true' || req.body.featured === true;

  if (!title) {
    for (const f of files) fs.rmSync(f.path, { force: true });
    res.status(400).json({ error: 'يرجى إدخال عنوان للألبوم.' });
    return;
  }

  if (files.length === 0) {
    res.status(400).json({ error: 'يرجى رفع صورة واحدة على الأقل.' });
    return;
  }

  const photos = files.map((file, idx) => {
    const cleanName = path.basename(file.originalname, path.extname(file.originalname));
    return {
      src: `/uploads/${file.filename}`,
      caption: cleanName || `${title} — ${idx + 1}`,
    };
  });

  const album = createAlbum({
    title,
    description,
    category: categories[0] || category || 'عام',
    categories,
    people,
    tags,
    featured,
    photos,
  });

  invalidateMediaCache();
  logAdminAction(req.adminUser!.username, 'إنشاء ألبوم', album.title, `${photos.length} صور`);
  void submitIndexNowUrls([
    '/',
    `/album/${encodeURIComponent(album.slug)}`,
    `/category/${encodeURIComponent(album.category)}`,
    ...album.people.map((p) => `/person/${encodeURIComponent(p)}`),
  ]);
  res.status(201).json({ album });
});

adminRouter.put('/albums/:id', (req: AuthedRequest, res) => {
  const tagsRaw = req.body?.tags;
  const tags = Array.isArray(tagsRaw)
    ? tagsRaw.map(String)
    : typeof tagsRaw === 'string'
      ? tagsRaw
          .split(/[,،\s#]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

  const people =
    req.body?.people !== undefined ? parseCommaList(req.body.people) : undefined;

  const photoCaptions =
    req.body?.photoCaptions &&
    typeof req.body.photoCaptions === 'object' &&
    !Array.isArray(req.body.photoCaptions)
      ? (req.body.photoCaptions as Record<string, string>)
      : undefined;

  const categories =
    req.body?.categories !== undefined ? parseCommaList(req.body.categories) : undefined;

  const updated = updateAlbum(String(req.params.id), {
    title: req.body?.title,
    slug: req.body?.slug,
    description: req.body?.description,
    category: req.body?.category,
    categories,
    people,
    featured: typeof req.body?.featured === 'boolean' ? req.body.featured : undefined,
    rating: req.body?.rating !== undefined ? Number(req.body.rating) : undefined,
    coverImage: req.body?.coverImage,
    sourceWebsite:
      typeof req.body?.sourceWebsite === 'string' ? req.body.sourceWebsite : undefined,
    sourceUrl: typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl : undefined,
    tags,
    photoCaptions,
  });

  if (!updated) {
    res.status(404).json({ error: 'الألبوم غير موجود.' });
    return;
  }

  logAdminAction(req.adminUser!.username, 'تعديل ألبوم', updated.title);
  void submitIndexNowUrls([
    `/album/${encodeURIComponent(updated.slug)}`,
    `/category/${encodeURIComponent(updated.category)}`,
    ...updated.people.map((p) => `/person/${encodeURIComponent(p)}`),
  ]);
  res.json({ album: updated });
});

adminRouter.post('/albums/:id/photos', upload.array('photos', 50), (req: AuthedRequest, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'يرجى اختيار صورة واحدة على الأقل.' });
    return;
  }

  const photos = files.map((file) => ({
    src: `/uploads/${file.filename}`,
    caption: path.basename(file.originalname, path.extname(file.originalname)),
  }));

  const updated = addPhotosToAlbum(String(req.params.id), photos);
  if (!updated) {
    for (const f of files) fs.rmSync(f.path, { force: true });
    res.status(404).json({ error: 'الألبوم غير موجود.' });
    return;
  }

  invalidateMediaCache();
  logAdminAction(req.adminUser!.username, 'إضافة صور لألبوم', updated.title, `${files.length} صور`);
  res.status(201).json({ album: updated });
});

adminRouter.delete('/albums/:id/photos/:photoId', (req: AuthedRequest, res) => {
  try {
    const { album, deletedSrc } = deletePhotoFromAlbum(
      String(req.params.id),
      String(req.params.photoId)
    );
    if (!album) {
      res.status(404).json({ error: 'الصورة غير موجودة.' });
      return;
    }

    if (deletedSrc && deletedSrc.startsWith('/uploads/')) {
      fs.rmSync(path.join(UPLOADS_DIR, path.basename(deletedSrc)), { force: true });
      invalidateMediaCache();
    }

    logAdminAction(req.adminUser!.username, 'حذف صورة من ألبوم', album.title);
    res.json({ album });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر حذف الصورة.' });
  }
});

adminRouter.delete('/albums/:id', (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT title FROM albums WHERE id = ?')
    .get(String(req.params.id)) as unknown as { title: string } | undefined;

  const { deleted, uploadPaths } = deleteAlbum(String(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'الألبوم غير موجود.' });
    return;
  }

  for (const relPath of uploadPaths) {
    fs.rmSync(path.join(UPLOADS_DIR, path.basename(relPath)), { force: true });
  }
  invalidateMediaCache();

  logAdminAction(req.adminUser!.username, 'حذف ألبوم', existing?.title || String(req.params.id));
  res.json({ ok: true, id: req.params.id });
});

// ===== 3. People / Models / Actors Management (Paginated) =====
adminRouter.get('/people', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 30;
  res.json(listPeoplePaginated({ q, page, limit }));
});

adminRouter.post('/people', (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
  const avatar = typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال الاسم.' });
    return;
  }
  try {
    const person = createPerson(name, bio, avatar);
    logAdminAction(req.adminUser!.username, 'إضافة شخصية/موديل', name);
    res.status(201).json({ person, ...listPeoplePaginated({ page: 1, limit: 30 }) });
  } catch {
    res.status(409).json({ error: 'هذا الاسم مسجل بالفعل.' });
  }
});

adminRouter.put('/people/:id', (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
  const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : undefined;
  const avatar = typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : undefined;
  try {
    const updated = updatePerson(Number(req.params.id), { name, bio, avatar });
    if (!updated) {
      res.status(404).json({ error: 'السجل غير موجود.' });
      return;
    }
    logAdminAction(req.adminUser!.username, 'تعديل شخصية/موديل', updated.name);
    res.json({ person: updated, ...listPeoplePaginated({ page: 1, limit: 30 }) });
  } catch {
    res.status(409).json({ error: 'يوجد سجل آخر بهذا الاسم.' });
  }
});

adminRouter.delete('/people/:id', (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT name FROM people WHERE id = ?')
    .get(Number(req.params.id)) as unknown as { name: string } | undefined;
  const ok = deletePerson(Number(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'السجل غير موجود.' });
    return;
  }
  logAdminAction(req.adminUser!.username, 'حذف شخصية/موديل', existing?.name || `#${req.params.id}`);
  res.json({ ok: true, ...listPeoplePaginated({ page: 1, limit: 30 }) });
});

// ===== 4. Categories Management =====
adminRouter.get('/categories', (_req, res) => {
  res.json({ categories: listCategories() });
});

adminRouter.post('/categories', (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم التصنيف.' });
    return;
  }
  try {
    const category = createCategory(name);
    logAdminAction(req.adminUser!.username, 'إضافة تصنيف', name);
    res.status(201).json({ category, categories: listCategories() });
  } catch {
    res.status(409).json({ error: 'هذا التصنيف موجود بالفعل.' });
  }
});

adminRouter.put('/categories/:id', (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الجديد للتصنيف.' });
    return;
  }
  try {
    const updated = renameCategory(Number(req.params.id), name);
    if (!updated) {
      res.status(404).json({ error: 'التصنيف غير موجود.' });
      return;
    }
    logAdminAction(req.adminUser!.username, 'تعديل تصنيف', name);
    res.json({ category: updated, categories: listCategories() });
  } catch {
    res.status(409).json({ error: 'يوجد تصنيف آخر بهذا الاسم.' });
  }
});

adminRouter.delete('/categories/:id', (req: AuthedRequest, res) => {
  const ok = deleteCategory(Number(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'التصنيف غير موجود.' });
    return;
  }
  logAdminAction(req.adminUser!.username, 'حذف تصنيف', `#${req.params.id}`);
  res.json({ ok: true, categories: listCategories() });
});

// ===== 5. Tags Management (Paginated) =====
adminRouter.get('/tags', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 60;
  res.json(listTagsPaginated({ q, page, limit }));
});

adminRouter.put('/tags/:tag', (req: AuthedRequest, res) => {
  const oldTag = decodeURIComponent(String(req.params.tag));
  const newTag = typeof req.body?.newTag === 'string' ? req.body.newTag.trim() : '';
  if (!newTag) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الجديد للوسم.' });
    return;
  }
  const affected = renameTag(oldTag, newTag);
  logAdminAction(req.adminUser!.username, 'إعادة تسمية وسم', `${oldTag} ← ${newTag}`);
  res.json({ ok: true, affected, ...listTagsPaginated({ page: 1, limit: 60 }) });
});

adminRouter.delete('/tags/:tag', (req: AuthedRequest, res) => {
  const tag = decodeURIComponent(String(req.params.tag));
  const removed = deleteTag(tag);
  logAdminAction(req.adminUser!.username, 'حذف وسم', `#${tag}`);
  res.json({ ok: true, removed, ...listTagsPaginated({ page: 1, limit: 60 }) });
});

// ===== 6. Media Library (Paginated & Indexed) =====
adminRouter.get('/media', (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  let names = getUploadFileNames();
  if (q) {
    names = names.filter((n) => n.toLowerCase().includes(q));
  }

  const total = names.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  const pageNames = names.slice(offset, offset + limit);

  // Check inUse ONLY for the 40 items on this page using indexed lookups!
  const pageUrls = pageNames.map((n) => `/uploads/${n}`);
  const usedSet = new Set<string>();
  if (pageUrls.length > 0) {
    const ph = pageUrls.map(() => '?').join(',');
    const usedPhotos = db
      .prepare(`SELECT DISTINCT src FROM photos WHERE src IN (${ph})`)
      .all(...pageUrls) as unknown as { src: string }[];
    const usedCovers = db
      .prepare(`SELECT DISTINCT cover_image FROM albums WHERE cover_image IN (${ph})`)
      .all(...pageUrls) as unknown as { cover_image: string }[];
    for (const r of usedPhotos) usedSet.add(r.src);
    for (const r of usedCovers) usedSet.add(r.cover_image);
  }

  const items: {
    name: string;
    url: string;
    sizeBytes: number;
    source: 'upload' | 'curated';
    inUse: boolean;
    modifiedAt: string;
  }[] = [];

  for (const name of pageNames) {
    const full = path.join(UPLOADS_DIR, name);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        const url = `/uploads/${name}`;
        items.push({
          name,
          url,
          sizeBytes: stat.size,
          source: 'upload',
          inUse: usedSet.has(url),
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    } catch {
      // skip concurrently removed files
    }
  }

  res.json({
    items,
    total,
    page,
    limit,
    totalPages,
    hasMore: offset + pageNames.length < total,
  });
});

adminRouter.post('/media/upload', upload.array('photos', 30), (req: AuthedRequest, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'يرجى اختيار صور للرفع.' });
    return;
  }
  invalidateMediaCache();
  const uploaded = files.map((f) => ({
    name: f.filename,
    url: `/uploads/${f.filename}`,
    sizeBytes: f.size,
  }));
  logAdminAction(req.adminUser!.username, 'رفع صور للمكتبة', `${files.length} صور`);
  res.status(201).json({ uploaded });
});

adminRouter.delete('/media/:filename', (req: AuthedRequest, res) => {
  const safeName = path.basename(String(req.params.filename));
  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'الملف غير موجود في مجلد المرفوعات.' });
    return;
  }
  fs.rmSync(fullPath, { force: true });
  invalidateMediaCache();
  logAdminAction(req.adminUser!.username, 'حذف ملف من المكتبة', safeName);
  res.json({ ok: true });
});

// ===== 7. Site Settings & Search Engine Verification / IndexNow =====
adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: getSiteSettings(), indexNow: getIndexNowStatus() });
});

adminRouter.put('/settings', (req: AuthedRequest, res) => {
  const updated = updateSiteSettings({
    siteName: req.body?.siteName,
    siteTagline: req.body?.siteTagline,
    siteDescription: req.body?.siteDescription,
    siteUrl: req.body?.siteUrl,
    googleAnalyticsId: req.body?.googleAnalyticsId,
    googleSiteVerification: req.body?.googleSiteVerification,
    bingSiteVerification: req.body?.bingSiteVerification,
    indexNowEnabled:
      typeof req.body?.indexNowEnabled === 'boolean' ? req.body.indexNowEnabled : undefined,
    indexNowKey: req.body?.indexNowKey,
    albumsPerPage:
      req.body?.albumsPerPage !== undefined ? Number(req.body.albumsPerPage) : undefined,
    allowPublicUploads: false,
  });
  logAdminAction(req.adminUser!.username, 'تحديث إعدادات الموقع والـ SEO', updated.siteName);
  res.json({ settings: updated, indexNow: getIndexNowStatus() });
});

adminRouter.get('/indexnow/status', (_req, res) => {
  res.json({ indexNow: getIndexNowStatus() });
});

adminRouter.post('/indexnow/submit', async (req: AuthedRequest, res) => {
  const result = await submitAllSiteUrlsToIndexNow();
  logAdminAction(
    req.adminUser!.username,
    'إرسال إلى Bing IndexNow',
    `${result.submittedCount} رابط`,
    result.ok ? 'نجاح' : 'فشل'
  );
  res.status(result.ok ? 200 : 400).json({ result, indexNow: getIndexNowStatus() });
});

adminRouter.post('/indexnow/regenerate-key', (req: AuthedRequest, res) => {
  const key = regenerateIndexNowKey();
  logAdminAction(req.adminUser!.username, 'توليد مفتاح IndexNow جديد', key.slice(0, 8));
  res.json({ key, indexNow: getIndexNowStatus() });
});
