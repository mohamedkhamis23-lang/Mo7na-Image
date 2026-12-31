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

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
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

function toIsoDate(raw: string | null | undefined, fallback: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback;
}

const SITEMAP_ALBUMS_PER_SHARD = 1000;
const SITEMAP_TAXONOMY_PER_SHARD = 2000;
const PUBLISHED_FILTER = "(a.scheduled_at IS NULL OR a.scheduled_at <= datetime('now'))";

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
      `Disallow: ${prefix}/favorites`,
      `Disallow: ${prefix}/*?q=`,
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('text/plain; charset=utf-8').send(body);
  });

  // 3. Sharded Sitemap Index (scales to 50,000+ albums, thousands of people & tags)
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

    const totalPeople = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT ap.person_id) as c
           FROM album_people ap
           JOIN albums a ON a.id = ap.album_id
           WHERE ${PUBLISHED_FILTER}`
        )
        .get() as unknown as { c: number }
    ).c;

    const totalTags = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT at.tag) as c
           FROM album_tags at
           JOIN albums a ON a.id = at.album_id
           WHERE ${PUBLISHED_FILTER}`
        )
        .get() as unknown as { c: number }
    ).c;

    const entries: string[] = [
      `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-static.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`,
      `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-categories.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`,
    ];

    const peopleShards = Math.ceil(totalPeople / SITEMAP_TAXONOMY_PER_SHARD);
    for (let page = 1; page <= peopleShards; page++) {
      entries.push(
        `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-people-${page}.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
      );
    }

    const tagShards = Math.ceil(totalTags / SITEMAP_TAXONOMY_PER_SHARD);
    for (let page = 1; page <= tagShards; page++) {
      entries.push(
        `  <sitemap>\n    <loc>${escapeXml(`${baseUrl}/sitemap-tags-${page}.xml`)}</loc>\n    <lastmod>${nowIso}</lastmod>\n  </sitemap>`
      );
    }

    const albumShards = Math.max(1, Math.ceil(totalAlbums / SITEMAP_ALBUMS_PER_SHARD));
    for (let page = 1; page <= albumShards; page++) {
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

  // 3a. Static sitemap shard (Home, Categories Directory, People Directory)
  router.get('/sitemap-static.xml', (req, res) => {
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();
    const pages = [
      { loc: `${baseUrl}/`, changefreq: 'daily', priority: '1.0' },
      { loc: `${baseUrl}/categories`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/people`, changefreq: 'daily', priority: '0.9' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...pages.map(
        (p) =>
          [
            '  <url>',
            `    <loc>${escapeXml(p.loc)}</loc>`,
            `    <lastmod>${nowIso}</lastmod>`,
            `    <changefreq>${p.changefreq}</changefreq>`,
            `    <priority>${p.priority}</priority>`,
            '  </url>',
          ].join('\n')
      ),
      '</urlset>',
    ].join('\n');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3b. Categories sitemap shard (/category/:name)
  router.get('/sitemap-categories.xml', (req, res) => {
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();

    const rows = db
      .prepare(
        `SELECT c.name, MAX(a.published_at) as lastPublished, COUNT(DISTINCT a.id) as albumCount
         FROM categories c
         LEFT JOIN album_categories ac ON ac.category = c.name
         JOIN albums a ON (a.id = ac.album_id OR a.category = c.name)
         WHERE ${PUBLISHED_FILTER}
         GROUP BY c.id
         HAVING albumCount > 0
         ORDER BY albumCount DESC, c.id ASC`
      )
      .all() as unknown as { name: string; lastPublished: string | null; albumCount: number }[];

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...rows.map((r) =>
        [
          '  <url>',
          `    <loc>${escapeXml(`${baseUrl}/category/${encodeURIComponent(r.name)}`)}</loc>`,
          `    <lastmod>${toIsoDate(r.lastPublished, nowIso)}</lastmod>`,
          '    <changefreq>daily</changefreq>',
          '    <priority>0.85</priority>',
          '  </url>',
        ].join('\n')
      ),
      '</urlset>',
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3c. People sitemap shards (/person/:name)
  router.get('/sitemap-people-:page.xml', (req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.params.page || '1'), 10) || 1);
    const offset = (page - 1) * SITEMAP_TAXONOMY_PER_SHARD;
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();

    const rows = db
      .prepare(
        `SELECT p.name, MAX(a.published_at) as lastPublished, COUNT(DISTINCT a.id) as albumCount
         FROM people p
         JOIN album_people ap ON ap.person_id = p.id
         JOIN albums a ON a.id = ap.album_id
         WHERE ${PUBLISHED_FILTER}
         GROUP BY p.id
         ORDER BY albumCount DESC, p.id ASC
         LIMIT ? OFFSET ?`
      )
      .all(SITEMAP_TAXONOMY_PER_SHARD, offset) as unknown as {
      name: string;
      lastPublished: string | null;
      albumCount: number;
    }[];

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...rows.map((r) =>
        [
          '  <url>',
          `    <loc>${escapeXml(`${baseUrl}/person/${encodeURIComponent(r.name)}`)}</loc>`,
          `    <lastmod>${toIsoDate(r.lastPublished, nowIso)}</lastmod>`,
          '    <changefreq>weekly</changefreq>',
          '    <priority>0.85</priority>',
          '  </url>',
        ].join('\n')
      ),
      '</urlset>',
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3d. Tags sitemap shards (/tag/:tag)
  router.get('/sitemap-tags-:page.xml', (req, res) => {
    const page = Math.max(1, Number.parseInt(String(req.params.page || '1'), 10) || 1);
    const offset = (page - 1) * SITEMAP_TAXONOMY_PER_SHARD;
    const baseUrl = getPublicBaseUrl(req);
    const nowIso = new Date().toISOString();

    const rows = db
      .prepare(
        `SELECT at.tag, MAX(a.published_at) as lastPublished, COUNT(DISTINCT a.id) as albumCount
         FROM album_tags at
         JOIN albums a ON a.id = at.album_id
         WHERE ${PUBLISHED_FILTER}
         GROUP BY at.tag
         ORDER BY albumCount DESC, at.tag ASC
         LIMIT ? OFFSET ?`
      )
      .all(SITEMAP_TAXONOMY_PER_SHARD, offset) as unknown as {
      tag: string;
      lastPublished: string | null;
      albumCount: number;
    }[];

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...rows.map((r) =>
        [
          '  <url>',
          `    <loc>${escapeXml(`${baseUrl}/tag/${encodeURIComponent(r.tag)}`)}</loc>`,
          `    <lastmod>${toIsoDate(r.lastPublished, nowIso)}</lastmod>`,
          '    <changefreq>weekly</changefreq>',
          '    <priority>0.75</priority>',
          '  </url>',
        ].join('\n')
      ),
      '</urlset>',
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3e. Album Image Sitemap shards: /sitemap-albums-1.xml, /sitemap-albums-2.xml, ...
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
      const lastmod = toIsoDate(album.publishedAt, nowIso);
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

function buildBreadcrumbSchema(items: { name: string; url: string }[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function buildAlbumItemListSchema(
  baseUrl: string,
  name: string,
  albums: { slug: string; title: string; coverImage: string }[]
): Record<string, unknown> {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: albums.length,
    itemListElement: albums.map((a, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: `${baseUrl}/album/${encodeURIComponent(a.slug)}`,
      name: a.title,
      ...(a.coverImage ? { image: toAbsoluteAsset(baseUrl, a.coverImage) } : {}),
    })),
  };
}

/**
 * Server-side injects route-specific SEO meta tags, OpenGraph/Twitter cards,
 * rich Schema.org @graph JSON-LD, Google/Bing verification, GA4, and crawlable
 * fallback HTML links for Home, Album, Category, Person, Tag, and Directory routes.
 */
export function renderSeoHtml(
  req: Request,
  rawHtml: string
): { html: string; status: number; redirectTo?: string } {
  const settings = getSiteSettings();
  const baseUrl = getPublicBaseUrl(req);
  const reqPath = (req.path || '/').replace(/\/+$/, '') || '/';
  const isAdmin = reqPath === '/admin' || reqPath.startsWith('/admin/');
  const isFavorites = reqPath === '/favorites';
  const hasSearchQuery = typeof req.query.q === 'string' && req.query.q.trim().length > 0;

  let status = 200;
  let pageTitle = `${settings.siteName} — ${settings.siteTagline}`;
  let pageDesc = settings.siteDescription;
  let canonicalUrl = `${baseUrl}/`;
  let ogType: 'website' | 'article' | 'profile' = 'website';
  let ogImage = '';
  let ogImageAlt = settings.siteName;
  let robotsDirective = 'index, follow, max-image-preview:large, max-snippet:-1';
  const extraMeta: string[] = [];
  let ssrFallbackHtml = '';

  const websiteId = `${baseUrl}/#website`;
  const orgId = `${baseUrl}/#organization`;

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': orgId,
      name: settings.siteName,
      url: `${baseUrl}/`,
    },
    {
      '@type': 'WebSite',
      '@id': websiteId,
      name: settings.siteName,
      description: settings.siteDescription,
      url: `${baseUrl}/`,
      inLanguage: 'ar',
      publisher: { '@id': orgId },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  const albumMatch = reqPath.match(/^\/album\/(.+)$/);
  const categoryMatch = reqPath.match(/^\/category\/(.+)$/);
  const personMatch = reqPath.match(/^\/person\/(.+)$/);
  const tagMatch = reqPath.match(/^\/tag\/(.+)$/);

  if (isAdmin) {
    pageTitle = `لوحة الإدارة — ${settings.siteName}`;
    canonicalUrl = `${baseUrl}/admin`;
    robotsDirective = 'noindex, nofollow';
  } else if (isFavorites) {
    pageTitle = `مجموعتي — ${settings.siteName}`;
    canonicalUrl = `${baseUrl}/favorites`;
    robotsDirective = 'noindex, follow';
  } else if (albumMatch) {
    const slug = safeDecode(albumMatch[1]);
    const album = db
      .prepare(
        `SELECT a.id, a.slug, a.title, a.description, a.cover_image as coverImage,
                a.views, a.likes, a.rating, a.photo_count as photoCount, a.published_at as publishedAt,
                a.category
         FROM albums a
         WHERE a.slug = ?`
      )
      .get(slug) as unknown as
      | {
          id: string;
          slug: string;
          title: string;
          description: string;
          coverImage: string;
          views: number;
          likes: number;
          rating: number;
          photoCount: number;
          publishedAt: string;
          category: string;
        }
      | undefined;

    if (!album) {
      // Check 301 permanent redirect table for old/legacy album slugs
      const redirected = db
        .prepare(
          `SELECT a.slug FROM album_slug_redirects r
           INNER JOIN albums a ON a.id = r.album_id
           WHERE r.old_slug = ?`
        )
        .get(slug) as unknown as { slug: string } | undefined;
      if (redirected?.slug) {
        return {
          html: '',
          status: 301,
          redirectTo: `${BASE_PATH}/album/${encodeURIComponent(redirected.slug)}`,
        };
      }
      status = 404;
      pageTitle = `الألبوم غير موجود — ${settings.siteName}`;
      canonicalUrl = `${baseUrl}/album/${encodeURIComponent(slug)}`;
      robotsDirective = 'noindex, follow';
    } else {
      const photos = db
        .prepare('SELECT src, caption FROM photos WHERE album_id = ? ORDER BY sort_order ASC LIMIT 24')
        .all(album.id) as unknown as { src: string; caption: string }[];
      const people = (
        db
          .prepare(
            `SELECT p.name FROM people p
             JOIN album_people ap ON ap.person_id = p.id
             WHERE ap.album_id = ?
             ORDER BY p.name ASC`
          )
          .all(album.id) as unknown as { name: string }[]
      ).map((r) => r.name);
      const tags = (
        db
          .prepare('SELECT tag FROM album_tags WHERE album_id = ? ORDER BY tag ASC')
          .all(album.id) as unknown as { tag: string }[]
      ).map((r) => r.tag);
      const cats = (
        db
          .prepare('SELECT category FROM album_categories WHERE album_id = ? ORDER BY category ASC')
          .all(album.id) as unknown as { category: string }[]
      ).map((r) => r.category);
      const allCats = cats.length > 0 ? cats : [album.category];

      const totalPhotos = album.photoCount || photos.length;
      pageTitle = `${album.title} — ${settings.siteName}`;
      pageDesc =
        (album.description || '').trim() ||
        `شاهد ألبوم ${album.title} (${totalPhotos} صورة عالية الدقة) في قسم ${album.category} على ${settings.siteName}.`;
      canonicalUrl = `${baseUrl}/album/${encodeURIComponent(album.slug)}`;
      ogType = 'article';
      ogImage = toAbsoluteAsset(baseUrl, album.coverImage);
      ogImageAlt = album.title;

      extraMeta.push(
        `<meta property="article:published_time" content="${escapeHtmlAttr(toIsoDate(album.publishedAt, new Date().toISOString()))}" />`,
        `<meta property="article:section" content="${escapeHtmlAttr(album.category)}" />`
      );
      for (const kw of [...people, ...tags].slice(0, 10)) {
        extraMeta.push(`<meta property="article:tag" content="${escapeHtmlAttr(kw)}" />`);
      }

      const imageObjects = photos.map((p, idx) => ({
        '@type': 'ImageObject',
        contentUrl: toAbsoluteAsset(baseUrl, p.src),
        url: toAbsoluteAsset(baseUrl, p.src),
        name: p.caption || `${album.title} - ${idx + 1}`,
        caption: p.caption || album.title,
        representativeOfPage: idx === 0,
      }));

      graph.push(
        {
          '@type': 'ImageGallery',
          '@id': `${canonicalUrl}#gallery`,
          name: album.title,
          headline: album.title,
          description: pageDesc,
          url: canonicalUrl,
          isPartOf: { '@id': websiteId },
          publisher: { '@id': orgId },
          datePublished: album.publishedAt,
          inLanguage: 'ar',
          numberOfItems: totalPhotos,
          genre: allCats,
          keywords: [...allCats, ...people, ...tags].join(', '),
          ...(ogImage ? { image: ogImage, thumbnailUrl: ogImage } : {}),
          ...(people.length > 0
            ? {
                about: people.map((name) => ({
                  '@type': 'Person',
                  name,
                  url: `${baseUrl}/person/${encodeURIComponent(name)}`,
                })),
              }
            : {}),
          interactionStatistic: [
            {
              '@type': 'InteractionCounter',
              interactionType: 'https://schema.org/ViewAction',
              userInteractionCount: album.views,
            },
            {
              '@type': 'InteractionCounter',
              interactionType: 'https://schema.org/LikeAction',
              userInteractionCount: album.likes,
            },
          ],
          ...(imageObjects.length > 0 ? { associatedMedia: imageObjects } : {}),
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', url: `${baseUrl}/` },
          { name: 'التصنيفات', url: `${baseUrl}/categories` },
          { name: album.category, url: `${baseUrl}/category/${encodeURIComponent(album.category)}` },
          { name: album.title, url: canonicalUrl },
        ])
      );

      ssrFallbackHtml = [
        `<main dir="rtl">`,
        `<nav aria-label="breadcrumb"><a href="${escapeHtmlAttr(`${baseUrl}/`)}">الرئيسية</a> / <a href="${escapeHtmlAttr(`${baseUrl}/category/${encodeURIComponent(album.category)}`)}">${escapeHtmlText(album.category)}</a> / <span>${escapeHtmlText(album.title)}</span></nav>`,
        `<h1>${escapeHtmlText(album.title)}</h1>`,
        `<p>${escapeHtmlText(pageDesc)}</p>`,
        ...people.map(
          (p) =>
            `<a href="${escapeHtmlAttr(`${baseUrl}/person/${encodeURIComponent(p)}`)}">${escapeHtmlText(p)}</a>`
        ),
        ...tags.map(
          (t) =>
            `<a href="${escapeHtmlAttr(`${baseUrl}/tag/${encodeURIComponent(t)}`)}">#${escapeHtmlText(t)}</a>`
        ),
        `</main>`,
      ].join('');
    }
  } else if (reqPath === '/categories') {
    const cats = db
      .prepare(
        `SELECT c.name, COUNT(DISTINCT a.id) as albumCount
         FROM categories c
         LEFT JOIN album_categories ac ON ac.category = c.name
         LEFT JOIN albums a ON (a.id = ac.album_id OR a.category = c.name) AND ${PUBLISHED_FILTER}
         GROUP BY c.id
         HAVING albumCount > 0
         ORDER BY albumCount DESC, c.id ASC
         LIMIT 60`
      )
      .all() as unknown as { name: string; albumCount: number }[];

    pageTitle = `جميع التصنيفات — ${settings.siteName}`;
    pageDesc = `تصفح جميع تصنيفات ألبومات الصور عالية الدقة في ${settings.siteName}.`;
    canonicalUrl = `${baseUrl}/categories`;

    graph.push(
      {
        '@type': 'CollectionPage',
        name: pageTitle,
        description: pageDesc,
        url: canonicalUrl,
        isPartOf: { '@id': websiteId },
        inLanguage: 'ar',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: cats.length,
          itemListElement: cats.map((c, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: c.name,
            url: `${baseUrl}/category/${encodeURIComponent(c.name)}`,
          })),
        },
      },
      buildBreadcrumbSchema([
        { name: 'الرئيسية', url: `${baseUrl}/` },
        { name: 'التصنيفات', url: canonicalUrl },
      ])
    );

    ssrFallbackHtml = `<main dir="rtl"><h1>التصنيفات — ${escapeHtmlText(settings.siteName)}</h1><ul>${cats
      .map(
        (c) =>
          `<li><a href="${escapeHtmlAttr(`${baseUrl}/category/${encodeURIComponent(c.name)}`)}">${escapeHtmlText(c.name)} (${c.albumCount})</a></li>`
      )
      .join('')}</ul></main>`;
  } else if (categoryMatch) {
    const categoryName = safeDecode(categoryMatch[1]);
    const catRow = db
      .prepare('SELECT id, name FROM categories WHERE name = ?')
      .get(categoryName) as unknown as { id: number; name: string } | undefined;

    if (!catRow) {
      status = 404;
      pageTitle = `التصنيف غير موجود — ${settings.siteName}`;
      canonicalUrl = `${baseUrl}/category/${encodeURIComponent(categoryName)}`;
      robotsDirective = 'noindex, follow';
    } else {
      const countRow = db
        .prepare(
          `SELECT COUNT(DISTINCT a.id) as c
           FROM albums a
           WHERE (a.category = ? OR EXISTS (SELECT 1 FROM album_categories ac WHERE ac.album_id = a.id AND ac.category = ?))
             AND ${PUBLISHED_FILTER}`
        )
        .get(catRow.name, catRow.name) as unknown as { c: number };

      const albums = db
        .prepare(
          `SELECT a.slug, a.title, a.cover_image as coverImage
           FROM albums a
           WHERE (a.category = ? OR EXISTS (SELECT 1 FROM album_categories ac WHERE ac.album_id = a.id AND ac.category = ?))
             AND ${PUBLISHED_FILTER}
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT 24`
        )
        .all(catRow.name, catRow.name) as unknown as {
        slug: string;
        title: string;
        coverImage: string;
      }[];

      pageTitle = `صور ${catRow.name} (${countRow.c} ألبوم) — ${settings.siteName}`;
      pageDesc = `تصفح ${countRow.c} ألبوم صور في تصنيف ${catRow.name} عالية الدقة على ${settings.siteName}.`;
      canonicalUrl = `${baseUrl}/category/${encodeURIComponent(catRow.name)}`;
      if (albums[0]?.coverImage) {
        ogImage = toAbsoluteAsset(baseUrl, albums[0].coverImage);
        ogImageAlt = `صور ${catRow.name}`;
      }

      graph.push(
        {
          '@type': 'CollectionPage',
          name: pageTitle,
          description: pageDesc,
          url: canonicalUrl,
          isPartOf: { '@id': websiteId },
          inLanguage: 'ar',
          mainEntity: buildAlbumItemListSchema(baseUrl, `ألبومات ${catRow.name}`, albums),
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', url: `${baseUrl}/` },
          { name: 'التصنيفات', url: `${baseUrl}/categories` },
          { name: catRow.name, url: canonicalUrl },
        ])
      );

      ssrFallbackHtml = `<main dir="rtl"><h1>تصنيف: ${escapeHtmlText(catRow.name)}</h1><p>${escapeHtmlText(pageDesc)}</p><ul>${albums
        .map(
          (a) =>
            `<li><a href="${escapeHtmlAttr(`${baseUrl}/album/${encodeURIComponent(a.slug)}`)}">${escapeHtmlText(a.title)}</a></li>`
        )
        .join('')}</ul></main>`;
    }
  } else if (reqPath === '/people') {
    const people = db
      .prepare(
        `SELECT p.name, COUNT(DISTINCT a.id) as albumCount
         FROM people p
         JOIN album_people ap ON ap.person_id = p.id
         JOIN albums a ON a.id = ap.album_id AND ${PUBLISHED_FILTER}
         GROUP BY p.id
         ORDER BY albumCount DESC, p.name ASC
         LIMIT 60`
      )
      .all() as unknown as { name: string; albumCount: number }[];

    pageTitle = `الشخصيات والموديلز — ${settings.siteName}`;
    pageDesc = `دليل الشخصيات والنجوم والموديلز وأحدث ألبومات صورهم عالية الدقة في ${settings.siteName}.`;
    canonicalUrl = `${baseUrl}/people`;

    graph.push(
      {
        '@type': 'CollectionPage',
        name: pageTitle,
        description: pageDesc,
        url: canonicalUrl,
        isPartOf: { '@id': websiteId },
        inLanguage: 'ar',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: people.length,
          itemListElement: people.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'Person',
              name: p.name,
              url: `${baseUrl}/person/${encodeURIComponent(p.name)}`,
            },
          })),
        },
      },
      buildBreadcrumbSchema([
        { name: 'الرئيسية', url: `${baseUrl}/` },
        { name: 'الشخصيات والموديلز', url: canonicalUrl },
      ])
    );

    ssrFallbackHtml = `<main dir="rtl"><h1>الشخصيات والموديلز — ${escapeHtmlText(settings.siteName)}</h1><ul>${people
      .map(
        (p) =>
          `<li><a href="${escapeHtmlAttr(`${baseUrl}/person/${encodeURIComponent(p.name)}`)}">${escapeHtmlText(p.name)} (${p.albumCount})</a></li>`
      )
      .join('')}</ul></main>`;
  } else if (personMatch) {
    const personName = safeDecode(personMatch[1]);
    const personRow = db
      .prepare('SELECT id, name, bio, avatar FROM people WHERE name = ?')
      .get(personName) as unknown as
      | { id: number; name: string; bio: string; avatar: string }
      | undefined;

    if (!personRow) {
      status = 404;
      pageTitle = `الصفحة غير موجودة — ${settings.siteName}`;
      canonicalUrl = `${baseUrl}/person/${encodeURIComponent(personName)}`;
      robotsDirective = 'noindex, follow';
    } else {
      const stats = db
        .prepare(
          `SELECT COUNT(DISTINCT a.id) as albumCount, COALESCE(SUM(a.photo_count), 0) as photoCount
           FROM albums a
           JOIN album_people ap ON ap.album_id = a.id
           WHERE ap.person_id = ? AND ${PUBLISHED_FILTER}`
        )
        .get(personRow.id) as unknown as { albumCount: number; photoCount: number };

      const albums = db
        .prepare(
          `SELECT a.slug, a.title, a.cover_image as coverImage
           FROM albums a
           JOIN album_people ap ON ap.album_id = a.id
           WHERE ap.person_id = ? AND ${PUBLISHED_FILTER}
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT 24`
        )
        .all(personRow.id) as unknown as {
        slug: string;
        title: string;
        coverImage: string;
      }[];

      pageTitle = `صور ${personRow.name} (${stats.albumCount} ألبوم) — ${settings.siteName}`;
      pageDesc =
        (personRow.bio || '').trim() ||
        `تصفح ${stats.albumCount} ألبوم و ${stats.photoCount} صورة عالية الدقة لـ ${personRow.name} على ${settings.siteName}.`;
      canonicalUrl = `${baseUrl}/person/${encodeURIComponent(personRow.name)}`;
      ogType = 'profile';
      const coverSrc = personRow.avatar || albums[0]?.coverImage || '';
      if (coverSrc) {
        ogImage = toAbsoluteAsset(baseUrl, coverSrc);
        ogImageAlt = personRow.name;
      }

      graph.push(
        {
          '@type': 'ProfilePage',
          name: pageTitle,
          description: pageDesc,
          url: canonicalUrl,
          isPartOf: { '@id': websiteId },
          inLanguage: 'ar',
          mainEntity: {
            '@type': 'Person',
            name: personRow.name,
            description: pageDesc,
            url: canonicalUrl,
            ...(ogImage ? { image: ogImage } : {}),
          },
          hasPart: buildAlbumItemListSchema(baseUrl, `ألبومات ${personRow.name}`, albums),
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', url: `${baseUrl}/` },
          { name: 'الشخصيات والموديلز', url: `${baseUrl}/people` },
          { name: personRow.name, url: canonicalUrl },
        ])
      );

      ssrFallbackHtml = `<main dir="rtl"><h1>صور ${escapeHtmlText(personRow.name)}</h1><p>${escapeHtmlText(pageDesc)}</p><ul>${albums
        .map(
          (a) =>
            `<li><a href="${escapeHtmlAttr(`${baseUrl}/album/${encodeURIComponent(a.slug)}`)}">${escapeHtmlText(a.title)}</a></li>`
        )
        .join('')}</ul></main>`;
    }
  } else if (tagMatch) {
    const tagName = safeDecode(tagMatch[1]);
    const countRow = db
      .prepare(
        `SELECT COUNT(DISTINCT a.id) as c
         FROM albums a
         JOIN album_tags at ON at.album_id = a.id
         WHERE at.tag = ? AND ${PUBLISHED_FILTER}`
      )
      .get(tagName) as unknown as { c: number };

    if (countRow.c === 0) {
      status = 404;
      pageTitle = `الوسم غير موجود — ${settings.siteName}`;
      canonicalUrl = `${baseUrl}/tag/${encodeURIComponent(tagName)}`;
      robotsDirective = 'noindex, follow';
    } else {
      const albums = db
        .prepare(
          `SELECT a.slug, a.title, a.cover_image as coverImage
           FROM albums a
           JOIN album_tags at ON at.album_id = a.id
           WHERE at.tag = ? AND ${PUBLISHED_FILTER}
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT 24`
        )
        .all(tagName) as unknown as { slug: string; title: string; coverImage: string }[];

      pageTitle = `صور #${tagName} (${countRow.c} ألبوم) — ${settings.siteName}`;
      pageDesc = `استعرض ${countRow.c} ألبوم صور مرتبط بوسم #${tagName} على ${settings.siteName}.`;
      canonicalUrl = `${baseUrl}/tag/${encodeURIComponent(tagName)}`;
      if (albums[0]?.coverImage) {
        ogImage = toAbsoluteAsset(baseUrl, albums[0].coverImage);
        ogImageAlt = `#${tagName}`;
      }

      graph.push(
        {
          '@type': 'CollectionPage',
          name: pageTitle,
          description: pageDesc,
          url: canonicalUrl,
          isPartOf: { '@id': websiteId },
          inLanguage: 'ar',
          mainEntity: buildAlbumItemListSchema(baseUrl, `ألبومات #${tagName}`, albums),
        },
        buildBreadcrumbSchema([
          { name: 'الرئيسية', url: `${baseUrl}/` },
          { name: `#${tagName}`, url: canonicalUrl },
        ])
      );

      ssrFallbackHtml = `<main dir="rtl"><h1>وسم: #${escapeHtmlText(tagName)}</h1><ul>${albums
        .map(
          (a) =>
            `<li><a href="${escapeHtmlAttr(`${baseUrl}/album/${encodeURIComponent(a.slug)}`)}">${escapeHtmlText(a.title)}</a></li>`
        )
        .join('')}</ul></main>`;
    }
  } else {
    // Homepage (or search query on homepage)
    if (hasSearchQuery) {
      const q = String(req.query.q).trim();
      pageTitle = `نتائج البحث: ${q} — ${settings.siteName}`;
      robotsDirective = 'noindex, follow';
    }

    const latestAlbums = db
      .prepare(
        `SELECT slug, title, cover_image as coverImage
         FROM albums
         WHERE scheduled_at IS NULL OR scheduled_at <= datetime('now')
         ORDER BY views DESC, created_at DESC
         LIMIT 20`
      )
      .all() as unknown as { slug: string; title: string; coverImage: string }[];

    const topCats = db
      .prepare(
        `SELECT c.name FROM categories c
         LEFT JOIN album_categories ac ON ac.category = c.name
         JOIN albums a ON (a.id = ac.album_id OR a.category = c.name) AND ${PUBLISHED_FILTER}
         GROUP BY c.id
         ORDER BY COUNT(DISTINCT a.id) DESC
         LIMIT 20`
      )
      .all() as unknown as { name: string }[];

    const topPeople = db
      .prepare(
        `SELECT p.name FROM people p
         JOIN album_people ap ON ap.person_id = p.id
         JOIN albums a ON a.id = ap.album_id AND ${PUBLISHED_FILTER}
         GROUP BY p.id
         ORDER BY COUNT(DISTINCT a.id) DESC
         LIMIT 20`
      )
      .all() as unknown as { name: string }[];

    if (latestAlbums[0]?.coverImage) {
      ogImage = toAbsoluteAsset(baseUrl, latestAlbums[0].coverImage);
    }

    graph.push({
      '@type': 'CollectionPage',
      name: pageTitle,
      description: pageDesc,
      url: canonicalUrl,
      isPartOf: { '@id': websiteId },
      inLanguage: 'ar',
      mainEntity: buildAlbumItemListSchema(baseUrl, settings.siteName, latestAlbums),
    });

    ssrFallbackHtml = [
      `<main dir="rtl">`,
      `<h1>${escapeHtmlText(pageTitle)}</h1>`,
      `<nav><a href="${escapeHtmlAttr(`${baseUrl}/categories`)}">التصنيفات</a> <a href="${escapeHtmlAttr(`${baseUrl}/people`)}">الشخصيات</a>`,
      ...topCats.map(
        (c) =>
          `<a href="${escapeHtmlAttr(`${baseUrl}/category/${encodeURIComponent(c.name)}`)}">${escapeHtmlText(c.name)}</a>`
      ),
      ...topPeople.map(
        (p) =>
          `<a href="${escapeHtmlAttr(`${baseUrl}/person/${encodeURIComponent(p.name)}`)}">${escapeHtmlText(p.name)}</a>`
      ),
      `</nav><ul>`,
      ...latestAlbums.map(
        (a) =>
          `<li><a href="${escapeHtmlAttr(`${baseUrl}/album/${encodeURIComponent(a.slug)}`)}">${escapeHtmlText(a.title)}</a></li>`
      ),
      `</ul></main>`,
    ].join('');
  }

  const headParts: string[] = [
    `<meta name="description" content="${escapeHtmlAttr(pageDesc)}" />`,
    `<meta name="robots" content="${escapeHtmlAttr(robotsDirective)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(settings.siteName)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(pageDesc)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:locale" content="ar_AR" />`,
    `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(pageDesc)}" />`,
    ...extraMeta,
  ];

  if (ogImage) {
    headParts.push(`<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`);
    headParts.push(`<meta property="og:image:alt" content="${escapeHtmlAttr(ogImageAlt)}" />`);
    headParts.push(`<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`);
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

  const jsonLdDoc = {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
  const safeJsonLd = JSON.stringify(jsonLdDoc).replace(/</g, '\\u003c');
  headParts.push(`<script type="application/ld+json">${safeJsonLd}</script>`);

  let html = rawHtml.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(pageTitle)}</title>`
  );
  html = html.replace('</head>', `    ${headParts.join('\n    ')}\n  </head>`);

  if (ssrFallbackHtml) {
    html = html.replace(
      '<div id="root"></div>',
      `<div id="root"><noscript>${ssrFallbackHtml}</noscript></div>`
    );
  }

  return { html, status };
}
