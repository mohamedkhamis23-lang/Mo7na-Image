import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import cors from 'cors';
import multer from 'multer';
import { BASE_PATH } from './base-path';
import { closeDatabase, initDatabase, UPLOADS_DIR } from './db';
import { getSiteSettings, initAdminDefaults, requireAdmin } from './auth';
import { seedIfEmpty } from './seed';
import { adminRouter } from './admin-routes';
import {
  createAlbum,
  deleteAlbum,
  getAlbumBySlug,
  getPopularTags,
  getStats,
  listAlbums,
  listCategories,
  listPeople,
  toggleLikeAlbum,
} from './repository';
import type { SortMode } from '../src/types';

// Initialize SQLite schema, admin defaults, and seed initial data if empty
initDatabase();
initAdminDefaults();
seedIfEmpty();

const app = express();
const PORT = Number(process.env.PORT) || 4002;
const HOST = process.env.HOST || '127.0.0.1';

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'false' ? false : 1);

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (allowedOrigins.length > 0) {
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) cb(null, true);
        else cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );
} else {
  app.use(cors());
}

app.use(express.json({ limit: '15mb' }));

// Multer configuration for real multipart image uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(ext)
      ? ext
      : '.jpg';
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    cb(null, `img-${unique}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB per photo
    files: 30,
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('يُسمح برفع ملفات الصور فقط (JPG, PNG, WebP, AVIF).'));
    }
  },
});

function buildCoreRouter(): Router {
  const router = Router();

  // Serve uploaded images statically
  router.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      maxAge: '7d',
    })
  );

  // Mount Admin API router
  router.use('/api/admin', adminRouter);

  // Public site settings & categories
  router.get('/api/settings', (_req, res) => {
    res.json({
      settings: getSiteSettings(),
      categories: listCategories().map((c) => c.name),
    });
  });

  router.get('/api/categories', (_req, res) => {
    res.json({ categories: listCategories() });
  });

  router.get('/api/people', (_req, res) => {
    res.json({ people: listPeople() });
  });

  // Health & stats
  router.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'marid-arabic-gallery-api',
      basePath: BASE_PATH || '/',
      stats: getStats(),
    });
  });

  // List albums with optional search, category, tag, person, and sort
  router.get('/api/albums', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
    const person = typeof req.query.person === 'string' ? req.query.person : undefined;
    const sort = typeof req.query.sort === 'string' ? (req.query.sort as SortMode) : 'popular';

    const albums = listAlbums({ q, category, tag, person, sort });
    res.json({
      albums,
      total: albums.length,
      stats: getStats(),
    });
  });

  // Popular tags
  router.get('/api/tags', (_req, res) => {
    res.json({ tags: getPopularTags() });
  });

  // Single album by slug (increments view count)
  router.get('/api/albums/:slug', (req, res) => {
    const result = getAlbumBySlug(req.params.slug, true);
    if (!result) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }
    res.json(result);
  });

  // Create album with multipart image uploads (Admin only)
  router.post('/api/albums', requireAdmin, upload.array('photos', 50), (req, res) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim() : 'عام';
    const peopleRaw = typeof req.body.people === 'string' ? req.body.people : '';
    const tagsRaw = typeof req.body.tags === 'string' ? req.body.tags : '';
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

    const people = peopleRaw
      .split(/[,،\n]+/)
      .map((p: string) => p.trim())
      .filter(Boolean);

    const tags = tagsRaw
      .split(/[,،\s#]+/)
      .map((t: string) => t.trim())
      .filter(Boolean);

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
      category,
      people,
      tags,
      featured,
      photos,
    });

    res.status(201).json({ album });
  });

  // Toggle like on an album
  router.post('/api/albums/:id/like', (req, res) => {
    const liked = req.body?.liked !== false;
    const updated = toggleLikeAlbum(req.params.id, liked);
    if (!updated) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }
    res.json(updated);
  });

  // Delete an album and remove any locally uploaded files (Admin only)
  router.delete('/api/albums/:id', requireAdmin, (req, res) => {
    const { deleted, uploadPaths } = deleteAlbum(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }

    for (const relPath of uploadPaths) {
      const filename = path.basename(relPath);
      const fullPath = path.join(UPLOADS_DIR, filename);
      fs.rmSync(fullPath, { force: true });
    }

    res.json({ ok: true, id: req.params.id });
  });

  // Production static frontend serving (when dist/ exists)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      router.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }));
    }
    router.use(express.static(distDir, { index: false, maxAge: '1h' }));
    router.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/uploads/')
      ) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexPath);
    });
  }

  return router;
}

const coreRouter = buildCoreRouter();
if (BASE_PATH) {
  app.use(BASE_PATH, coreRouter);
}
app.use('/', coreRouter);

// Multer & general error handler
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('[api error]', err);
    res.status(400).json({ error: err.message || 'حدث خطأ أثناء معالجة الطلب.' });
  }
);

const server = app.listen(PORT, HOST, () => {
  console.log(`[marid-api] Server listening on http://${HOST}:${PORT}${BASE_PATH || ''}`);
});

function gracefulShutdown(signal: string) {
  console.log(`[marid-api] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    closeDatabase();
    process.exit(0);
  });
  setTimeout(() => {
    closeDatabase();
    process.exit(1);
  }, 8_000).unref?.();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
