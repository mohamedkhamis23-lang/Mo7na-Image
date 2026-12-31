import crypto from 'node:crypto';
import { getSiteSettings } from './auth';
import { BASE_PATH } from './base-path';
import { db } from './db';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS_PER_BATCH = 10_000;

export interface IndexNowSubmissionResult {
  ok: boolean;
  skipped?: boolean;
  status: number;
  submittedCount: number;
  batches: number;
  message: string;
  keyLocation?: string;
}

export interface IndexNowStatus {
  enabled: boolean;
  key: string;
  keyFilePath: string;
  keyLocation: string;
  host: string;
  siteUrlConfigured: boolean;
  lastStatus: string;
  lastSubmittedAt: string;
  lastUrlCount: number;
  lastMessage: string;
}

function upsertSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

function getSettingValue(key: string): string {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key) as unknown as
    | { value: string }
    | undefined;
  return row?.value || '';
}

export function isValidIndexNowKey(key: string): boolean {
  return /^[a-zA-Z0-9-]{8,128}$/.test(key.trim());
}

export function ensureIndexNowKey(): string {
  const existing = getSettingValue('indexNowKey').trim();
  if (isValidIndexNowKey(existing)) return existing;

  const envKey = (process.env.INDEXNOW_KEY || '').trim();
  const nextKey = isValidIndexNowKey(envKey) ? envKey : crypto.randomBytes(16).toString('hex');
  upsertSetting('indexNowKey', nextKey);
  return nextKey;
}

export function regenerateIndexNowKey(): string {
  const nextKey = crypto.randomBytes(16).toString('hex');
  upsertSetting('indexNowKey', nextKey);
  return nextKey;
}

export function resolvePublicBaseUrl(): { baseUrl: string; host: string } | null {
  const settings = getSiteSettings();
  const raw = (settings.siteUrl || '').trim().replace(/\/+$/, '');
  if (!raw || !/^https?:\/\//i.test(raw)) return null;

  try {
    const parsed = new URL(raw);
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local')
    ) {
      return null;
    }

    let baseUrl = raw;
    if (BASE_PATH && !baseUrl.endsWith(BASE_PATH)) {
      if (!parsed.pathname || parsed.pathname === '/') {
        baseUrl = `${baseUrl}${BASE_PATH}`;
      }
    }
    return { baseUrl, host: parsed.host };
  } catch {
    return null;
  }
}

export function getIndexNowStatus(): IndexNowStatus {
  const settings = getSiteSettings();
  const key = ensureIndexNowKey();
  const keyFilePath = `${BASE_PATH}/${key}.txt`;
  const resolved = resolvePublicBaseUrl();

  return {
    enabled: settings.indexNowEnabled,
    key,
    keyFilePath,
    keyLocation: resolved ? `${resolved.baseUrl}/${key}.txt` : '',
    host: resolved?.host || '',
    siteUrlConfigured: Boolean(resolved),
    lastStatus: getSettingValue('indexNowLastStatus'),
    lastSubmittedAt: getSettingValue('indexNowLastSubmittedAt'),
    lastUrlCount: Number(getSettingValue('indexNowLastUrlCount') || 0),
    lastMessage: getSettingValue('indexNowLastMessage'),
  };
}

function recordSubmissionStatus(status: number | string, count: number, message: string): void {
  try {
    upsertSetting('indexNowLastStatus', String(status));
    upsertSetting('indexNowLastSubmittedAt', new Date().toISOString());
    upsertSetting('indexNowLastUrlCount', String(count));
    upsertSetting('indexNowLastMessage', message.slice(0, 300));
  } catch {
    // ignore logging failure
  }
}

export async function submitIndexNowUrls(
  urlsOrPaths: string[],
  options: { force?: boolean } = {}
): Promise<IndexNowSubmissionResult> {
  const settings = getSiteSettings();
  if (!options.force && !settings.indexNowEnabled) {
    return {
      ok: true,
      skipped: true,
      status: 0,
      submittedCount: 0,
      batches: 0,
      message: 'IndexNow غير مفعّل حالياً في إعدادات الموقع.',
    };
  }

  const resolved = resolvePublicBaseUrl();
  if (!resolved) {
    const msg =
      'يرجى ضبط رابط النطاق الرسمي للموقع (مثل https://mo7na.com/image) في الإعدادات أولاً.';
    if (options.force) recordSubmissionStatus('config', 0, msg);
    return {
      ok: false,
      skipped: !options.force,
      status: 0,
      submittedCount: 0,
      batches: 0,
      message: msg,
    };
  }

  const key = ensureIndexNowKey();
  const keyLocation = `${resolved.baseUrl}/${key}.txt`;

  const uniqueUrls = Array.from(
    new Set(
      urlsOrPaths
        .map((u) => u.trim())
        .filter(Boolean)
        .map((u) => {
          if (/^https?:\/\//i.test(u)) return u;
          const rel = u.startsWith('/') ? u : `/${u}`;
          return rel === '/' ? `${resolved.baseUrl}/` : `${resolved.baseUrl}${rel}`;
        })
    )
  );

  if (uniqueUrls.length === 0) {
    return {
      ok: true,
      skipped: true,
      status: 0,
      submittedCount: 0,
      batches: 0,
      message: 'لا توجد روابط لإرسالها.',
      keyLocation,
    };
  }

  let submittedCount = 0;
  let batches = 0;
  let lastHttpStatus = 200;

  try {
    for (let i = 0; i < uniqueUrls.length; i += MAX_URLS_PER_BATCH) {
      const chunk = uniqueUrls.slice(i, i + MAX_URLS_PER_BATCH);
      const res = await fetch(INDEXNOW_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: resolved.host,
          key,
          keyLocation,
          urlList: chunk,
        }),
      });
      lastHttpStatus = res.status;
      batches += 1;
      if (res.status === 200 || res.status === 202) {
        submittedCount += chunk.length;
      } else {
        const text = await res.text().catch(() => '');
        const msg = `فشل الإرسال إلى IndexNow (HTTP ${res.status}): ${text.slice(0, 140)}`;
        recordSubmissionStatus(res.status, submittedCount, msg);
        return {
          ok: false,
          status: res.status,
          submittedCount,
          batches,
          message: msg,
          keyLocation,
        };
      }
    }

    const okMsg = `تم إرسال ${submittedCount} رابط إلى Bing / IndexNow بنجاح (HTTP ${lastHttpStatus}).`;
    recordSubmissionStatus(lastHttpStatus, submittedCount, okMsg);
    return {
      ok: true,
      status: lastHttpStatus,
      submittedCount,
      batches,
      message: okMsg,
      keyLocation,
    };
  } catch (err) {
    const msg = `خطأ في الاتصال بخادم IndexNow: ${err instanceof Error ? err.message : String(err)}`;
    recordSubmissionStatus('network', submittedCount, msg);
    return {
      ok: false,
      status: 0,
      submittedCount,
      batches,
      message: msg,
      keyLocation,
    };
  }
}

export async function submitAllSiteUrlsToIndexNow(): Promise<IndexNowSubmissionResult> {
  const albumSlugs = (
    db
      .prepare(
        "SELECT slug FROM albums WHERE scheduled_at IS NULL OR scheduled_at <= datetime('now') ORDER BY created_at DESC LIMIT 8500"
      )
      .all() as unknown as { slug: string }[]
  ).map((r) => `/album/${encodeURIComponent(r.slug)}`);

  const categoryPaths = (
    db
      .prepare(
        `SELECT DISTINCT c.name FROM categories c
         LEFT JOIN album_categories ac ON ac.category = c.name
         JOIN albums a ON (a.id = ac.album_id OR a.category = c.name)
         WHERE a.scheduled_at IS NULL OR a.scheduled_at <= datetime('now')
         LIMIT 500`
      )
      .all() as unknown as { name: string }[]
  ).map((r) => `/category/${encodeURIComponent(r.name)}`);

  const peoplePaths = (
    db
      .prepare(
        `SELECT DISTINCT p.name FROM people p
         JOIN album_people ap ON ap.person_id = p.id
         JOIN albums a ON a.id = ap.album_id
         WHERE a.scheduled_at IS NULL OR a.scheduled_at <= datetime('now')
         LIMIT 700`
      )
      .all() as unknown as { name: string }[]
  ).map((r) => `/person/${encodeURIComponent(r.name)}`);

  const tagPaths = (
    db
      .prepare(
        `SELECT DISTINCT at.tag FROM album_tags at
         JOIN albums a ON a.id = at.album_id
         WHERE a.scheduled_at IS NULL OR a.scheduled_at <= datetime('now')
         LIMIT 290`
      )
      .all() as unknown as { tag: string }[]
  ).map((r) => `/tag/${encodeURIComponent(r.tag)}`);

  const urls = [
    '/',
    '/categories',
    '/people',
    ...categoryPaths,
    ...peoplePaths,
    ...tagPaths,
    ...albumSlugs,
  ];
  return submitIndexNowUrls(urls, { force: true });
}
