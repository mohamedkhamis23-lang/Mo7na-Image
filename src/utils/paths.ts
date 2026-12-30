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
