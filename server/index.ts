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
import { registerSeoRoutes, renderSeoHtml } from './seo';
import { submitIndexNowUrls } from './indexnow';
import { markStaleImportJobsOnStartup } from './image-importer';
import {
  addAlbumComment,
  createAlbum,
  deleteAlbum,
  deleteAlbumComment,
  getAlbumBySlug,
  getAlbumComments,
  getAlbumReactions,
  getDiscoverPayload,
  getExplorePhotos,
  getFollowedUpdates,
  getPersonalizedRecommendations,
  getRandomAlbum,
  getStats,
  listAlbumsPaginated,
  listCategories,
  listPeoplePaginated,
  listTagsPaginated,
  recordAnalyticsEvent,
  toggleAlbumReaction,
  toggleLikeAlbum,
} from './repository';
import type { ReactionKey, SortMode } from '../src/types';

// Initialize SQLite schema, admin defaults, and seed initial data if empty
initDatabase();
initAdminDefaults();
seedIfEmpty();
markStaleImportJobsOnStartup();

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

  // Register SEO routes (robots.txt, sitemap.xml, IndexNow <key>.txt)
  registerSeoRoutes(router);

  // Dynamic PWA Web App Manifest (respects BASE_PATH automatically)
  router.get('/manifest.webmanifest', (_req, res) => {
    const settings = getSiteSettings();
    const scopePath = BASE_PATH ? `${BASE_PATH}/` : '/';
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      name: `${settings.siteName} — ${settings.siteTagline}`,
      short_name: settings.siteName,
      description: settings.siteDescription,
      lang: 'ar',
      dir: 'rtl',
      start_url: scopePath,
      scope: scopePath,
      display: 'standalone',
      background_color: '#f7f5f0',
      theme_color: '#c25624',
      orientation: 'portrait-primary',
      icons: [
        {
          src: `${scopePath}favicon.svg`,
          sizes: 'any',
          type: 'image/svg+xml',
          purpose: 'any maskable',
        },
      ],
    });
  });

  // Public site settings & categories
  router.get('/api/settings', (_req, res) => {
    res.json({
      settings: getSiteSettings(),
      categories: listCategories().map((c) => c.name),
    });
  });

  // Discovery rails (Album of the Day, Trending This Week, Big Collections, Upcoming Drops)
  router.get('/api/discover', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(getDiscoverPayload());
  });

  // Zero-login personalized recommendations ("Because you viewed…")
  router.post('/api/recommendations', (req, res) => {
    const seedAlbumIds = Array.isArray(req.body?.seedAlbumIds)
      ? req.body.seedAlbumIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const excludeIds = Array.isArray(req.body?.excludeIds)
      ? req.body.excludeIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const people = Array.isArray(req.body?.people)
      ? req.body.people.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const limit = Number(req.body?.limit) || 8;
    res.json(getPersonalizedRecommendations({ seedAlbumIds, excludeIds, people, limit }));
  });

  // Followed people & categories update check
  router.post('/api/updates', (req, res) => {
    const people = Array.isArray(req.body?.people)
      ? req.body.people.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const categories = Array.isArray(req.body?.categories)
      ? req.body.categories.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    res.json({ items: getFollowedUpdates({ people, categories }) });
  });

  // Full-screen Explore Photo Feed
  router.get('/api/explore-photos', (req, res) => {
    const limit = Number(req.query.limit) || 40;
    res.json({ items: getExplorePhotos(limit) });
  });

  // Lightweight first-party analytics (feeds 7-day Trending)
  const BOT_UA_RE = /bot|crawl|spider|slurp|curl|wget|headless|lighthouse/i;
  router.post('/api/analytics/track', (req, res) => {
    const ua = String(req.headers['user-agent'] || '');
    if (BOT_UA_RE.test(ua)) {
      res.status(204).end();
      return;
    }
    const eventType = typeof req.body?.eventType === 'string' ? req.body.eventType : 'pageview';
    const albumId = typeof req.body?.albumId === 'string' ? req.body.albumId : null;
    const query = typeof req.body?.query === 'string' ? req.body.query : '';
    recordAnalyticsEvent(eventType, albumId, query);
    res.status(204).end();
  });

  // Random album ("Surprise Me") — must be registered before /api/albums/:slug
  router.get('/api/albums/random', (req, res) => {
    const excludeId = typeof req.query.exclude === 'string' ? req.query.exclude : undefined;
    const album = getRandomAlbum(excludeId);
    if (!album) {
      res.status(404).json({ error: 'لا توجد ألبومات متاحة حالياً.' });
      return;
    }
    res.json({ album });
  });

  router.get('/api/categories', (_req, res) => {
    res.json({ categories: listCategories() });
  });

  router.get('/api/people', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 24;
    res.json(listPeoplePaginated({ q, page, limit }));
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

  // Paginated list of albums with optional FTS5 search, category, tag, person, minPhotos, ids, and sort
  router.get('/api/albums', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
    const person = typeof req.query.person === 'string' ? req.query.person : undefined;
    const sort = typeof req.query.sort === 'string' ? (req.query.sort as SortMode) : 'popular';
    const featured = req.query.featured === 'true';
    const minPhotos = Number(req.query.minPhotos) || undefined;
    const ids =
      typeof req.query.ids === 'string' && req.query.ids.trim()
        ? req.query.ids
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || getSiteSettings().albumsPerPage || 24;

    const result = listAlbumsPaginated({
      q,
      category,
      tag,
      person,
      sort,
      featured,
      minPhotos,
      ids,
      page,
      limit,
      mode: 'summary',
    });
    res.json({
      ...result,
      stats: getStats(),
    });
  });

  // Paginated popular tags
  router.get('/api/tags', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 40;
    res.json(listTagsPaginated({ q, page, limit }));
  });

  // Single album by slug (increments view count + tracks 7-day trending analytics)
  router.get('/api/albums/:slug', (req, res) => {
    const result = getAlbumBySlug(req.params.slug, true);
    if (!result) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }
    const ua = String(req.headers['user-agent'] || '');
    if (!/bot|crawl|spider|slurp|curl|wget|headless|lighthouse/i.test(ua)) {
      recordAnalyticsEvent('album_view', result.album.id);
    }
    res.json({
      ...result,
      reactions: getAlbumReactions(result.album.id),
      comments: getAlbumComments(result.album.id),
    });
  });

  // Album Reactions
  router.get('/api/albums/:id/reactions', (req, res) => {
    res.json({ reactions: getAlbumReactions(req.params.id) });
  });

  router.post('/api/albums/:id/reactions', (req, res) => {
    const reaction = typeof req.body?.reaction === 'string' ? (req.body.reaction as ReactionKey) : 'loved';
    const action = req.body?.action === 'remove' ? 'remove' : 'add';
    const reactions = toggleAlbumReaction(req.params.id, reaction, action);
    if (!reactions) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }
    res.json({ reactions });
  });

  // Album Comments
  router.get('/api/albums/:id/comments', (req, res) => {
    res.json({ comments: getAlbumComments(req.params.id) });
  });

  router.post('/api/albums/:id/comments', (req, res) => {
    const author = typeof req.body?.author === 'string' ? req.body.author : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    try {
      const comment = addAlbumComment(req.params.id, author, content);
      if (!comment) {
        res.status(404).json({ error: 'الألبوم غير موجود.' });
        return;
      }
      res.status(201).json({ comment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إضافة التعليق.' });
    }
  });

  router.delete('/api/admin/comments/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرف تعليق غير صالح.' });
      return;
    }
    const ok = deleteAlbumComment(id);
    if (!ok) {
      res.status(404).json({ error: 'التعليق غير موجود.' });
      return;
    }
    res.json({ ok: true, id });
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

    void submitIndexNowUrls(['/', `/album/${encodeURIComponent(album.slug)}`]);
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
    if (liked) {
      recordAnalyticsEvent('album_like', req.params.id);
    }
    res.json(updated);
  });

  // Delete an album and remove any locally uploaded files (Admin only)
  router.delete('/api/albums/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '');
    const { deleted, uploadPaths } = deleteAlbum(id);
    if (!deleted) {
      res.status(404).json({ error: 'الألبوم غير موجود.' });
      return;
    }

    for (const relPath of uploadPaths) {
      const filename = path.basename(relPath);
      const fullPath = path.join(UPLOADS_DIR, filename);
      fs.rmSync(fullPath, { force: true });
    }

    res.json({ ok: true, id });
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
      const rawHtml = fs.readFileSync(indexPath, 'utf8');
      const { html: rendered, status, redirectTo } = renderSeoHtml(req, rawHtml);
      if (redirectTo) {
        res.redirect(status === 301 ? 301 : 302, redirectTo);
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.status(status).type('text/html; charset=utf-8').send(rendered);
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
