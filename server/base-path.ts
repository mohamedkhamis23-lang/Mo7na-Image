/**
 * Centralized base-path helper for mounting under a subpath (e.g. /image on mo7na.com/image/)
 * or at root (BASE_PATH=/), mirroring mo7na-story and mo7na-video.
 */

function normalizeBasePath(raw?: string): string {
  const value = (raw ?? '/image').trim();
  if (!value || value === '/') return '';
  const withLeading = value.startsWith('/') ? value : `/${value}`;
  return withLeading.replace(/\/+$/, '');
}

export const BASE_PATH = normalizeBasePath(process.env.BASE_PATH ?? '/image');

export function withBasePath(subPath: string): string {
  if (/^https?:\/\//i.test(subPath)) return subPath;
  const clean = subPath.startsWith('/') ? subPath : `/${subPath}`;
  if (!BASE_PATH) return clean;
  if (clean === '/') return `${BASE_PATH}/`;
  if (clean.startsWith('/?')) return `${BASE_PATH}${clean}`;
  if (clean === BASE_PATH || clean.startsWith(`${BASE_PATH}/`) || clean.startsWith(`${BASE_PATH}?`)) {
    return clean;
  }
  return `${BASE_PATH}${clean}`;
}
