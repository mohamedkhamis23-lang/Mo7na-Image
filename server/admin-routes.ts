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
  addPhotosToAlbum,
  createCategory,
  deleteAlbum,
  deleteCategory,
  deletePhotoFromAlbum,
  deleteTag,
  getAdminOverview,
  getPopularTags,
  listAlbums,
  listCategories,
  renameCategory,
  renameTag,
  updateAlbum,
} from './repository';
import type { SortMode } from '../src/types';

export const adminRouter = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(ext) ? ext : '.jpg';
    cb(null, `img-${Date.now()}-${Math.random().toString(36).slice(2, 9)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 30 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('يُسمح برفع ملفات الصور فقط.'));
  },
});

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

// Protect all subsequent admin routes
adminRouter.use(requireAdmin);

// ===== 1. Overview & Diagnostics =====
adminRouter.get('/overview', (_req, res) => {
  const overview = getAdminOverview();

  // Compute disk usage of uploads folder
  let uploadBytes = 0;
  let uploadFilesCount = 0;
  if (fs.existsSync(UPLOADS_DIR)) {
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      const stat = fs.statSync(path.join(UPLOADS_DIR, file));
      if (stat.isFile()) {
        uploadBytes += stat.size;
        uploadFilesCount += 1;
      }
    }
  }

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
  });
});

// ===== 2. Albums Management =====
adminRouter.get('/albums', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : undefined;
  const sort = typeof req.query.sort === 'string' ? (req.query.sort as SortMode) : 'newest';
  const featuredOnly = req.query.featured === 'true';

  let albums = listAlbums({ q, category, sort });
  if (featuredOnly) {
    albums = albums.filter((a) => a.featured);
  }
  res.json({ albums, total: albums.length });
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

  const updated = updateAlbum(String(req.params.id), {
    title: req.body?.title,
    description: req.body?.description,
    category: req.body?.category,
    creatorName: req.body?.creatorName,
    creatorVerified: typeof req.body?.creatorVerified === 'boolean' ? req.body.creatorVerified : undefined,
    featured: typeof req.body?.featured === 'boolean' ? req.body.featured : undefined,
    rating: req.body?.rating !== undefined ? Number(req.body.rating) : undefined,
    coverImage: req.body?.coverImage,
    tags,
  });

  if (!updated) {
    res.status(404).json({ error: 'الألبوم غير موجود.' });
    return;
  }

  logAdminAction(req.adminUser!.username, 'تعديل ألبوم', updated.title);
  res.json({ album: updated });
});

adminRouter.post('/albums/:id/photos', upload.array('photos', 30), (req: AuthedRequest, res) => {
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

  logAdminAction(req.adminUser!.username, 'حذف ألبوم', existing?.title || String(req.params.id));
  res.json({ ok: true, id: req.params.id });
});

// ===== 3. Categories Management =====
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

// ===== 4. Tags Management =====
adminRouter.get('/tags', (_req, res) => {
  res.json({ tags: getPopularTags() });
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
  res.json({ ok: true, affected, tags: getPopularTags() });
});

adminRouter.delete('/tags/:tag', (req: AuthedRequest, res) => {
  const tag = decodeURIComponent(String(req.params.tag));
  const removed = deleteTag(tag);
  logAdminAction(req.adminUser!.username, 'حذف وسم', `#${tag}`);
  res.json({ ok: true, removed, tags: getPopularTags() });
});

// ===== 5. Media Library =====
adminRouter.get('/media', (_req, res) => {
  const publicImagesDir = path.resolve(process.cwd(), 'public', 'images');

  const usedSrcs = new Set(
    (db.prepare('SELECT DISTINCT src FROM photos').all() as unknown as { src: string }[]).map(
      (r) => r.src
    )
  );

  const items: {
    name: string;
    url: string;
    sizeBytes: number;
    source: 'upload' | 'curated';
    inUse: boolean;
    modifiedAt: string;
  }[] = [];

  if (fs.existsSync(UPLOADS_DIR)) {
    for (const name of fs.readdirSync(UPLOADS_DIR)) {
      const full = path.join(UPLOADS_DIR, name);
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        const url = `/uploads/${name}`;
        items.push({
          name,
          url,
          sizeBytes: stat.size,
          source: 'upload',
          inUse: usedSrcs.has(url),
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  if (fs.existsSync(publicImagesDir)) {
    for (const name of fs.readdirSync(publicImagesDir)) {
      const full = path.join(publicImagesDir, name);
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        const url = `/images/${name}`;
        items.push({
          name,
          url,
          sizeBytes: stat.size,
          source: 'curated',
          inUse: usedSrcs.has(url),
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  items.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  res.json({ items });
});

adminRouter.post('/media/upload', upload.array('photos', 20), (req: AuthedRequest, res) => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'يرجى اختيار صور للرفع.' });
    return;
  }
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
  logAdminAction(req.adminUser!.username, 'حذف ملف من المكتبة', safeName);
  res.json({ ok: true });
});

// ===== 6. Site Settings =====
adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: getSiteSettings() });
});

adminRouter.put('/settings', (req: AuthedRequest, res) => {
  const updated = updateSiteSettings({
    siteName: req.body?.siteName,
    siteTagline: req.body?.siteTagline,
    siteDescription: req.body?.siteDescription,
    albumsPerPage: req.body?.albumsPerPage !== undefined ? Number(req.body.albumsPerPage) : undefined,
    allowPublicUploads:
      typeof req.body?.allowPublicUploads === 'boolean' ? req.body.allowPublicUploads : undefined,
  });
  logAdminAction(req.adminUser!.username, 'تحديث إعدادات الموقع', updated.siteName);
  res.json({ settings: updated });
});
