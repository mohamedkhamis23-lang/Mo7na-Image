import { Router } from 'express';
import { AuthedRequest } from './auth';
import { db } from './db';
import {
  checkDuplicateImport,
  clearFinishedImportJobs,
  deleteImportJob,
  discoverArchiveLinks,
  DuplicateImportError,
  enqueueImportJob,
  fetchRemoteImageBuffer,
  getImportJob,
  getImportSource,
  IMPORT_SOURCES,
  listImportJobs,
  previewImageImport,
  retryImportJob,
} from './image-importer';

export const importerRouter = Router();

// GET /api/admin/import/sources — list supported import sources
importerRouter.get('/sources', (_req, res) => {
  res.json({
    sources: IMPORT_SOURCES.map((s) => ({
      id: s.id,
      name: s.name,
      referer: s.referer,
      description: s.description,
    })),
  });
});

// POST /api/admin/import/preview — fetch & parse article metadata + images + flag duplicates
importerRouter.post('/preview', async (req, res) => {
  const source = typeof req.body?.source === 'string' ? req.body.source : 'fngml.com';
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const html = typeof req.body?.html === 'string' ? req.body.html : undefined;

  try {
    const preview = await previewImageImport({ source, url, html });
    res.json({ preview });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذّر جلب بيانات المقال من الرابط.',
    });
  }
});

// POST /api/admin/import/discover-links — extract article links from a category/archive page
importerRouter.post('/discover-links', async (req, res) => {
  const source = typeof req.body?.source === 'string' ? req.body.source : 'fngml.com';
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const maxPages = Number(req.body?.maxPages) || 1;

  try {
    const result = await discoverArchiveLinks({ source, url, maxPages });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذّر استخراج الروابط من الصفحة.',
    });
  }
});

// POST /api/admin/import/check-duplicates — check batch URLs for duplicates
importerRouter.post('/check-duplicates', (req, res) => {
  const rawUrls: unknown[] = Array.isArray(req.body?.urls) ? req.body.urls : [];
  const results = rawUrls
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean)
    .slice(0, 200)
    .map((url) => ({
      url,
      duplicate: checkDuplicateImport({ sourceUrl: url }),
    }));

  res.json({
    total: results.length,
    duplicateCount: results.filter((r) => r.duplicate.isDuplicate).length,
    results,
  });
});

// POST /api/admin/import/jobs — start single, batch URLs, or pre-previewed/edited batch items
importerRouter.post('/jobs', (req: AuthedRequest, res) => {
  const adminUsername = req.adminUser?.username || 'admin';

  // Pre-previewed & edited batch items via `items: CreateImportJobInput[]`
  if (Array.isArray(req.body?.items)) {
    const rawItems = (req.body.items as Record<string, unknown>[]).slice(0, 200);
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'لا توجد عناصر صالحة للرفع.' });
      return;
    }

    const queued: ReturnType<typeof enqueueImportJob>[] = [];
    const skippedDuplicates: { url: string; duplicate: ReturnType<typeof checkDuplicateImport> }[] =
      [];
    const errors: { url: string; error: string }[] = [];

    for (const item of rawItems) {
      const itemUrl = typeof item?.url === 'string' ? item.url.trim() : '';
      try {
        const job = enqueueImportJob(
          {
            source: typeof item?.source === 'string' ? item.source : 'fngml.com',
            url: itemUrl,
            html: typeof item?.html === 'string' ? item.html : undefined,
            title: typeof item?.title === 'string' ? item.title : undefined,
            description: typeof item?.description === 'string' ? item.description : undefined,
            publishedAt: typeof item?.publishedAt === 'string' ? item.publishedAt : undefined,
            useOriginalDate: item?.useOriginalDate !== false,
            category: typeof item?.category === 'string' ? item.category : undefined,
            categories: Array.isArray(item?.categories)
              ? (item.categories as string[])
              : undefined,
            defaultCategory:
              typeof item?.defaultCategory === 'string' ? item.defaultCategory : undefined,
            mapCategoryToPeople: Boolean(item?.mapCategoryToPeople),
            people: Array.isArray(item?.people) ? (item.people as string[]) : undefined,
            tags: Array.isArray(item?.tags) ? (item.tags as string[]) : undefined,
            coverImageUrl:
              typeof item?.coverImageUrl === 'string' ? item.coverImageUrl : undefined,
            images: Array.isArray(item?.images)
              ? (item.images as Parameters<typeof enqueueImportJob>[0]['images'])
              : undefined,
            featured: Boolean(item?.featured),
            allowDuplicate: Boolean(item?.allowDuplicate),
          },
          adminUsername
        );
        queued.push(job);
      } catch (err) {
        if (err instanceof DuplicateImportError) {
          skippedDuplicates.push({ url: itemUrl, duplicate: err.duplicate });
        } else {
          errors.push({ url: itemUrl, error: err instanceof Error ? err.message : 'خطأ غير متوقع' });
        }
      }
    }

    res.status(202).json({
      queued,
      skippedDuplicates,
      errors,
    });
    return;
  }

  // Batch mode via `urls: string[]`
  if (Array.isArray(req.body?.urls)) {
    const source = typeof req.body?.source === 'string' ? req.body.source : 'fngml.com';
    const skipDuplicates = req.body?.skipDuplicates !== false;
    const defaultCategory =
      typeof req.body?.defaultCategory === 'string' ? req.body.defaultCategory : '__auto__';
    const mapCategoryToPeople = Boolean(req.body?.mapCategoryToPeople);
    const useOriginalDate = req.body?.useOriginalDate !== false;
    const featured = Boolean(req.body?.featured);
    const sharedPeople = Array.isArray(req.body?.people)
      ? (req.body.people as unknown[])
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean)
      : undefined;
    const sharedTags = Array.isArray(req.body?.tags)
      ? (req.body.tags as unknown[])
          .map((t) => (typeof t === 'string' ? t.trim() : ''))
          .filter(Boolean)
      : undefined;

    const urls = (req.body.urls as unknown[])
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter(Boolean)
      .slice(0, 200);

    if (urls.length === 0) {
      res.status(400).json({ error: 'الرجاء إدخال رابط واحد على الأقل للاستيراد.' });
      return;
    }

    const queued: ReturnType<typeof enqueueImportJob>[] = [];
    const skippedDuplicates: { url: string; duplicate: ReturnType<typeof checkDuplicateImport> }[] =
      [];
    const errors: { url: string; error: string }[] = [];

    for (const url of urls) {
      try {
        const job = enqueueImportJob(
          {
            source,
            url,
            defaultCategory,
            mapCategoryToPeople,
            useOriginalDate,
            featured,
            people: sharedPeople,
            tags: sharedTags,
            allowDuplicate: !skipDuplicates,
          },
          adminUsername
        );
        queued.push(job);
      } catch (err) {
        if (err instanceof DuplicateImportError) {
          skippedDuplicates.push({ url, duplicate: err.duplicate });
        } else {
          errors.push({ url, error: err instanceof Error ? err.message : 'خطأ غير متوقع' });
        }
      }
    }

    res.status(202).json({
      queued,
      skippedDuplicates,
      errors,
    });
    return;
  }

  // Single import job
  try {
    const job = enqueueImportJob(
      {
        source: typeof req.body?.source === 'string' ? req.body.source : 'fngml.com',
        url: typeof req.body?.url === 'string' ? req.body.url : '',
        html: typeof req.body?.html === 'string' ? req.body.html : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        description: typeof req.body?.description === 'string' ? req.body.description : undefined,
        publishedAt: typeof req.body?.publishedAt === 'string' ? req.body.publishedAt : undefined,
        useOriginalDate: req.body?.useOriginalDate !== false,
        category: typeof req.body?.category === 'string' ? req.body.category : undefined,
        categories: Array.isArray(req.body?.categories) ? req.body.categories : undefined,
        defaultCategory:
          typeof req.body?.defaultCategory === 'string' ? req.body.defaultCategory : undefined,
        mapCategoryToPeople: Boolean(req.body?.mapCategoryToPeople),
        people: Array.isArray(req.body?.people) ? req.body.people : undefined,
        tags: Array.isArray(req.body?.tags) ? req.body.tags : undefined,
        coverImageUrl:
          typeof req.body?.coverImageUrl === 'string' ? req.body.coverImageUrl : undefined,
        images: Array.isArray(req.body?.images) ? req.body.images : undefined,
        featured: Boolean(req.body?.featured),
        allowDuplicate: Boolean(req.body?.allowDuplicate),
      },
      adminUsername
    );
    res.status(202).json({ job });
  } catch (err) {
    if (err instanceof DuplicateImportError) {
      res.status(409).json({
        error: err.message,
        code: 'DUPLICATE_IMPORT',
        duplicate: err.duplicate,
      });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذّر بدء عملية الاستيراد.',
    });
  }
});

// GET /api/admin/import/jobs — list import jobs & history
importerRouter.get('/jobs', (req, res) => {
  const limit = Number(req.query.limit) || 100;
  res.json({ jobs: listImportJobs(limit) });
});

// POST /api/admin/import/jobs/clear-finished — remove completed/failed history logs
importerRouter.post('/jobs/clear-finished', (_req, res) => {
  const removed = clearFinishedImportJobs();
  res.json({ ok: true, removed });
});

// POST /api/admin/import/jobs/:id/retry — re-queue a failed job
importerRouter.post('/jobs/:id/retry', (req: AuthedRequest, res) => {
  try {
    const job = retryImportJob(String(req.params.id), req.adminUser?.username || 'admin');
    res.status(202).json({ job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذّر إعادة محاولة المهمة.',
    });
  }
});

// GET /api/admin/import/jobs/:id — get single job progress
importerRouter.get('/jobs/:id', (req, res) => {
  const job = getImportJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'مهمة الاستيراد غير موجودة.' });
    return;
  }
  res.json({ job });
});

// DELETE /api/admin/import/jobs/:id — delete finished/failed history log
importerRouter.delete('/jobs/:id', (req, res) => {
  try {
    const deleted = deleteImportJob(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'سجل الاستيراد غير موجود.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'تعذّر حذف سجل الاستيراد.',
    });
  }
});

/**
 * Admin-authenticated image preview proxy for hotlink-protected source images.
 * Accepts Authorization Bearer header or `?token=...` query param (for <img> tags)
 * and strictly restricts fetching to configured import source hosts.
 */
export const importerImageProxyRouter = Router();

importerImageProxyRouter.get('/proxy-image', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const token = bearerToken || queryToken;

  if (!token) {
    res.status(401).end();
    return;
  }

  const valid = db
    .prepare(
      `SELECT 1 as ok FROM admin_sessions WHERE token = ? AND expires_at > datetime('now')`
    )
    .get(token);
  if (!valid) {
    res.status(401).end();
    return;
  }

  const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const sourceId = typeof req.query.source === 'string' ? req.query.source : 'fngml.com';

  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    res.status(400).end();
    return;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.status(400).end();
    return;
  }

  let srcConfig;
  try {
    srcConfig = getImportSource(sourceId);
  } catch {
    res.status(400).end();
    return;
  }

  const host = parsed.hostname.toLowerCase();
  const allowed = srcConfig.hosts.some(
    (h) => host === h.toLowerCase() || host.endsWith(`.${h.toLowerCase()}`)
  );
  if (!allowed) {
    res.status(403).end();
    return;
  }

  try {
    const { buffer, info } = await fetchRemoteImageBuffer(targetUrl, srcConfig.referer);
    res.setHeader('Content-Type', info.mime);
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.send(buffer);
  } catch {
    res.status(502).end();
  }
});
