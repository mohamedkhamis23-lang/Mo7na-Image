import type { Request, Router } from 'express';
import { getSiteSettings } from './auth';
import { BASE_PATH } from './base-path';
import { db } from './db';
import { ensureIndexNowKey } from './indexnow';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function getPublicBaseUrl(req: Request): string {
  const settings = getSiteSettings();
  if (settings.siteUrl && /^https?:\/\//i.test(settings.siteUrl.trim())) {
    const clean = settings.siteUrl.trim().replace(/\/+$/, '');
    if (BASE_PATH && !clean.endsWith(BASE_PATH)) {
      try {
        const parsed = new URL(clean);
        if (!parsed.pathname || parsed.pathname === '/') {
          return `${clean}${BASE_PATH}`;
        }
      } catch {
        // use clean
      }
    }
    return clean;
  }
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() ||
    req.protocol ||
    'http';
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    '127.0.0.1:4002';
  return `${proto}://${host}${BASE_PATH}`;
}

function toAbsoluteAsset(baseUrl: string, assetPath: string): string {
  if (!assetPath) return '';
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  const clean = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  if (BASE_PATH && clean.startsWith(`${BASE_PATH}/`)) {
    return `${baseUrl}${clean.slice(BASE_PATH.length)}`;
  }
  return `${baseUrl}${clean}`;
}

export function registerSeoRoutes(router: Router): void {
  // 1. IndexNow ownership verification key file: GET <BASE_PATH>/<key>.txt
  router.get('/:keyFile', (req, res, next) => {
    const file = String(req.params.keyFile || '');
    if (!file.endsWith('.txt')) {
      next();
      return;
    }
    const activeKey = ensureIndexNowKey();
    if (file === `${activeKey}.txt`) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('text/plain; charset=utf-8').send(activeKey);
      return;
    }
    next();
  });

  // 2. robots.txt
  router.get('/robots.txt', (req, res) => {
    const baseUrl = getPublicBaseUrl(req);
    const prefix = BASE_PATH || '';
    const body = [
      'User-agent: *',
      `Allow: ${prefix || '/'}`,
      `Disallow: ${prefix}/api/`,
      `Disallow: ${prefix}/admin`,
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('text/plain; charset=utf-8').send(body);
  });

const SITEMAP_ALBUMS_PER_SHARD = 1000;

  // 3. Sharded Sitemap Index (scales cleanly to 50,000+ albums & 1,000,000+ images)
  router.get('/sitemap.xml', (req, res) => {
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();
    const totalAlbums = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM albums WHERE scheduled_at IS NULL OR scheduled_at <= datetime('now')"
        )
        .get() as unknown as { c: number }
    ).c;

    const shardCount = Math.max(1, Math.ceil(totalAlbums / SITEMAP_ALBUMS_PER_SHARD));
    const entries: string[] = [
      `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-static.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`,
    ];

    for (let page = 1; page <= shardCount; page++) {
      entries.push(
        `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-albums-${page}.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
      );
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...entries,
      '</sitemapindex>',
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3a. Static sitemap shard (Home)
  router.get('/sitemap-static.xml', (req, res) => {
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <url>',
      `    <loc>${escapeXml(`${baseUrl}/`)}</loc>`,
      `    <lastmod>${nowIso}</lastmod>`,
      '    <changefreq>daily</changefreq>',
      '    <priority>1.0</priority>',
      '  </url>',
      '</urlset>',
    ].join('\n');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3b. Album Image Sitemap shards: /sitemap-albums-1.xml, /sitemap-albums-2.xml, ...
  router.get('/sitemap-albums-:page.xml', (req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.params.page || '1'), 10) || 1);
    const offset = (page - 1) * SITEMAP_ALBUMS_PER_SHARD;
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();

    const albums = db
      .prepare(
        `SELECT id, slug, title, cover_image as coverImage, published_at as publishedAt
         FROM albums
         WHERE scheduled_at IS NULL OR scheduled_at <= datetime('now')
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(SITEMAP_ALBUMS_PER_SHARD, offset) as unknown as {
      id: string;
      slug: string;
      title: string;
      coverImage: string;
      publishedAt: string;
    }[];

    // Batch-load up to 15 photos per album using SQLite window function (zero N+1!)
    const photosByAlbum = new Map<string, { src: string; caption: string }[]>();
    if (albums.length > 0) {
      const ids = albums.map((a) => a.id);
      const ph = ids.map(() => '?').join(',');
      const photoRows = db
        .prepare(
          `SELECT album_id, src, caption FROM (
             SELECT album_id, src, caption,
                    ROW_NUMBER() OVER (PARTITION BY album_id ORDER BY sort_order ASC) as rn
             FROM photos
             WHERE album_id IN (${ph})
           ) WHERE rn <= 15`
        )
        .all(...ids) as unknown as { album_id: string; src: string; caption: string }[];

      for (const p of photoRows) {
        const list = photosByAlbum.get(p.album_id) ?? [];
        list.push({ src: p.src, caption: p.caption });
        photosByAlbum.set(p.album_id, list);
      }
    }

    const urlEntries: string[] = [];
    for (const album of albums) {
      const loc = `${baseUrl}/album/${encodeURIComponent(album.slug)}`;
      const lastmod = /^\d{4}-\d{2}-\d{2}/.test(album.publishedAt)
        ? new Date(album.publishedAt).toISOString()
        : nowIso;
      const photos = photosByAlbum.get(album.id) ?? [];

      const imageTags = photos
        .map((p) => {
          const imgUrl = toAbsoluteAsset(baseUrl, p.src);
          if (!imgUrl) return '';
          return [
            '    <image:image>',
            `      <image:loc>${escapeXml(imgUrl)}</image:loc>`,
            `      <image:title>${escapeXml(p.caption || album.title)}</image:title>`,
            '    </image:image>',
          ].join('\n');
        })
        .filter(Boolean);

      urlEntries.push(
        [
          '  <url>',
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${lastmod}</lastmod>`,
          '    <changefreq>weekly</changefreq>',
          '    <priority>0.8</priority>',
          ...imageTags,
          '  </url>',
        ].join('\n')
      );
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      ...urlEntries,
      '</urlset>',
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });
}

/**
 * Server-side injects SEO meta tags, Google Search Console verification, Bing msvalidate.01,
 * OpenGraph/Twitter tags, JSON-LD, and Google Analytics (GA4) into index.html.
 */
export function renderSeoHtml(req: Request, rawHtml: string): string {
  const settings = getSiteSettings();
  const baseUrl = getPublicBaseUrl(req);
  const reqPath = (req.path || '/').replace(/\/+$/, '') || '/';
  const isAdmin = reqPath === '/admin' || reqPath.startsWith('/admin/');

  let pageTitle = `${settings.siteName} — ${settings.siteTagline}`;
  let pageDesc = settings.siteDescription;
  let canonicalUrl = `${baseUrl}/`;
  let ogImage = '';
  let jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: settings.siteName,
    description: settings.siteDescription,
    url: `${baseUrl}/`,
    inLanguage: 'ar',
  };

  // Match /album/:slug for album-specific SEO metadata
  const albumMatch = reqPath.match(/^\/album\/([^/]+)$/);
  if (albumMatch) {
    const slug = decodeURIComponent(albumMatch[1]);
    const album = db
      .prepare(
        'SELECT title, description, cover_image as coverImage, published_at as publishedAt FROM albums WHERE slug = ?'
      )
      .get(slug) as unknown as
      | { title: string; description: string; coverImage: string; publishedAt: string }
      | undefined;

    if (album) {
      pageTitle = `${album.title} — ${settings.siteName}`;
      pageDesc = album.description || `${album.title} — ${settings.siteName}`;
      canonicalUrl = `${baseUrl}/album/${encodeURIComponent(slug)}`;
      ogImage = toAbsoluteAsset(baseUrl, album.coverImage);
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'ImageGallery',
        name: album.title,
        description: pageDesc,
        url: canonicalUrl,
        datePublished: album.publishedAt,
        inLanguage: 'ar',
        ...(ogImage ? { image: ogImage } : {}),
      };
    }
  }

  const headParts: string[] = [
    `<meta name="description" content="${escapeHtmlAttr(pageDesc)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:type" content="${albumMatch ? 'article' : 'website'}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(settings.siteName)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(pageDesc)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:locale" content="ar_AR" />`,
    `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(pageDesc)}" />`,
  ];

  if (ogImage) {
    headParts.push(`<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`);
    headParts.push(`<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`);
  }

  if (isAdmin) {
    headParts.push('<meta name="robots" content="noindex, nofollow" />');
  }

  if (settings.googleSiteVerification.trim()) {
    headParts.push(
      `<meta name="google-site-verification" content="${escapeHtmlAttr(settings.googleSiteVerification.trim())}" />`
    );
  }

  if (settings.bingSiteVerification.trim()) {
    headParts.push(
      `<meta name="msvalidate.01" content="${escapeHtmlAttr(settings.bingSiteVerification.trim())}" />`
    );
  }

  // Inject Google Analytics 4 (GA4) snippet on public pages when configured
  const gaId = settings.googleAnalyticsId.trim();
  if (!isAdmin && /^(?:G|GT|AW)-[A-Z0-9-]+$/i.test(gaId)) {
    const safeId = escapeHtmlAttr(gaId);
    headParts.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${safeId}',{send_page_view:false});</script>`
    );
  }

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  headParts.push(`<script type="application/ld+json">${safeJsonLd}</script>`);

  let html = rawHtml.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(pageTitle)}</title>`
  );
  html = html.replace('</head>', `    ${headParts.join('\n    ')}\n  </head>`);
  return html;
}
