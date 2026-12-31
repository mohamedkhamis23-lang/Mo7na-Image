/**
 * Frontend subpath-aware URL helpers (mirroring mo7na.com/story and mo7na.com/video).
 * Automatically reads Vite's import.meta.env.BASE_URL (e.g. '/image/' or '/').
 */

export const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

/**
 * Prefixes an app-relative path (e.g. '/api/albums', '/admin', '/') with BASE_PATH.
 */
export function withBase(subPath: string): string {
  const clean = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!BASE_PATH) return clean;
  if (clean === '/') return `${BASE_PATH}/`;
  if (clean.startsWith('/?') || clean.startsWith('/#')) return `${BASE_PATH}${clean}`;
  if (
    clean === BASE_PATH ||
    clean.startsWith(`${BASE_PATH}/`) ||
    clean.startsWith(`${BASE_PATH}?`) ||
    clean.startsWith(`${BASE_PATH}#`)
  ) {
    return clean;
  }
  return `${BASE_PATH}${clean}`;
}

/**
 * Strips BASE_PATH from window.location.pathname so route parsing works identically at / or /image/.
 */
export function stripBase(pathname: string): string {
  let decoded = pathname || '/';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw if malformed percent encoding
  }
  if (!BASE_PATH) return decoded || '/';
  if (decoded === BASE_PATH) return '/';
  if (decoded.startsWith(`${BASE_PATH}/`)) {
    return decoded.slice(BASE_PATH.length) || '/';
  }
  return decoded || '/';
}

/**
 * Resolves uploaded or static asset paths ('/uploads/...', '/images/...') under BASE_PATH,
 * while leaving external URLs ('https://...') and data/blob URLs untouched.
 */
export function resolveAssetUrl(url: string): string {
  if (!url) return '';
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('data:') ||
    url.startsWith('blob:')
  ) {
    return url;
  }
  return withBase(url);
}

// ===== Clean SEO Route Builders =====

export const homeHref = (): string => withBase('/');
export const categoriesHref = (): string => withBase('/categories');
export const peopleHref = (): string => withBase('/people');
export const favoritesHref = (): string => withBase('/favorites');
export const adminHref = (): string => withBase('/admin');
export const albumHref = (slug: string): string =>
  withBase(`/album/${encodeURIComponent(slug)}`);
export const categoryHref = (name: string): string =>
  withBase(`/category/${encodeURIComponent(name)}`);
export const personHref = (name: string): string =>
  withBase(`/person/${encodeURIComponent(name)}`);
export const tagHref = (tag: string): string =>
  withBase(`/tag/${encodeURIComponent(tag)}`);
export const sitemapHref = (): string => withBase('/sitemap.xml');

/**
 * Returns true for unmodified primary (left) mouse clicks so `<a href="...">`
 * can perform instant SPA navigation while Ctrl/Cmd/Shift/Middle clicks and
 * search engine crawlers follow the real URL natively.
 */
export function isPlainLeftClick(e: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export interface ParsedAppRoute {
  tab: 'discover' | 'categories' | 'people' | 'favorites' | 'admin';
  albumSlug: string | null;
  category: string | null;
  person: string | null;
  tag: string | null;
  searchQuery: string;
}

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Parses the browser pathname/search/hash into structured SPA route state.
 */
export function parseAppRoute(
  pathname: string,
  search = '',
  hash = ''
): ParsedAppRoute {
  const rel = stripBase(pathname).replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');
  const q = (params.get('q') || '').trim();

  if (rel === '/admin' || rel.startsWith('/admin/') || hash === '#admin') {
    return { tab: 'admin', albumSlug: null, category: null, person: null, tag: null, searchQuery: '' };
  }
  const albumMatch = rel.match(/^\/album\/(.+)$/);
  if (albumMatch) {
    return {
      tab: 'discover',
      albumSlug: safeDecodeSegment(albumMatch[1]),
      category: null,
      person: null,
      tag: null,
      searchQuery: '',
    };
  }
  if (hash.startsWith('#album/')) {
    return {
      tab: 'discover',
      albumSlug: safeDecodeSegment(hash.slice('#album/'.length)),
      category: null,
      person: null,
      tag: null,
      searchQuery: '',
    };
  }
  if (rel === '/categories') {
    return { tab: 'categories', albumSlug: null, category: null, person: null, tag: null, searchQuery: '' };
  }
  if (rel === '/people') {
    return { tab: 'people', albumSlug: null, category: null, person: null, tag: null, searchQuery: '' };
  }
  if (rel === '/favorites') {
    return { tab: 'favorites', albumSlug: null, category: null, person: null, tag: null, searchQuery: '' };
  }
  const categoryMatch = rel.match(/^\/category\/(.+)$/);
  if (categoryMatch) {
    return {
      tab: 'discover',
      albumSlug: null,
      category: safeDecodeSegment(categoryMatch[1]),
      person: null,
      tag: null,
      searchQuery: q,
    };
  }
  const personMatch = rel.match(/^\/person\/(.+)$/);
  if (personMatch) {
    return {
      tab: 'discover',
      albumSlug: null,
      category: null,
      person: safeDecodeSegment(personMatch[1]),
      tag: null,
      searchQuery: q,
    };
  }
  const tagMatch = rel.match(/^\/tag\/(.+)$/);
  if (tagMatch) {
    return {
      tab: 'discover',
      albumSlug: null,
      category: null,
      person: null,
      tag: safeDecodeSegment(tagMatch[1]),
      searchQuery: q,
    };
  }

  return {
    tab: 'discover',
    albumSlug: null,
    category: null,
    person: null,
    tag: null,
    searchQuery: q,
  };
}
