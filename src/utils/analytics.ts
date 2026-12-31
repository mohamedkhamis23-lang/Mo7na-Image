import { withBase } from './paths';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let lastTrackedKey = '';
let lastTrackedAt = 0;

/**
 * Ensures GA4 gtag.js is loaded if googleAnalyticsId is configured (fallback if not SSR-injected).
 */
export function ensureGoogleAnalyticsLoaded(measurementId?: string): void {
  if (typeof window === 'undefined') return;
  const id = (measurementId || '').trim();
  if (!/^(?:G|GT|AW)-[A-Z0-9-]+$/i.test(id)) return;
  if (window.location.pathname.includes('/admin')) return;

  if (typeof window.gtag === 'function') return;
  if (document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', id, { send_page_view: false });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

/**
 * Tracks a pageview in GA4 (deduplicated against rapid re-renders).
 */
export function trackPageView(params: {
  appPath: string;
  title: string;
  albumId?: string;
  albumTitle?: string;
}): void {
  if (typeof window === 'undefined') return;
  const fullPath = withBase(params.appPath);
  if (fullPath.includes('/admin')) return;

  const now = Date.now();
  const key = `${fullPath}|${params.albumId ?? ''}`;
  if (key === lastTrackedKey && now - lastTrackedAt < 2500) return;
  lastTrackedKey = key;
  lastTrackedAt = now;

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'page_view', {
      page_title: params.title,
      page_path: fullPath,
      page_location: `${window.location.origin}${fullPath}`,
    });
    if (params.albumId) {
      window.gtag('event', 'album_view', {
        album_id: params.albumId,
        album_title: params.albumTitle || params.title,
      });
    }
  }
}
