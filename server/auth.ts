import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db';

export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
}

export interface SiteSettings {
  siteName: string;
  siteTagline: string;
  siteDescription: string;
  siteUrl: string;
  googleAnalyticsId: string;
  googleSiteVerification: string;
  bingSiteVerification: string;
  indexNowEnabled: boolean;
  indexNowKey: string;
  albumsPerPage: number;
  allowPublicUploads: boolean;
}

export interface AuthedRequest extends Request {
  adminUser?: AdminUser;
}

export function hashPassword(password: string, salt?: string): string {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return `${actualSalt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initAdminDefaults(): void {
  const defaultUser = (process.env.ADMIN_USERNAME || 'admin').trim();
  const envPass = (process.env.ADMIN_PASSWORD || '').trim();
  const hasRealEnvPass = Boolean(envPass && envPass !== 'CHANGE_ME_TO_A_STRONG_PASSWORD');

  const existing = db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number };
  if (existing.c === 0) {
    const initialPass = hasRealEnvPass ? envPass : 'admin1234';
    db.prepare(
      'INSERT INTO admin_users (username, display_name, password_hash) VALUES (?, ?, ?)'
    ).run(defaultUser, 'المدير العام', hashPassword(initialPass));
  } else if (hasRealEnvPass) {
    const adminRow = db
      .prepare('SELECT id, password_hash FROM admin_users WHERE username = ?')
      .get(defaultUser) as unknown as { id: number; password_hash: string } | undefined;
    if (
      adminRow &&
      (verifyPassword('admin1234', adminRow.password_hash) ||
        process.env.SYNC_ADMIN_PASSWORD === 'true')
    ) {
      db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(
        hashPassword(envPass),
        adminRow.id
      );
      db.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(adminRow.id);
    }
  }

  const envIndexNowKey = (process.env.INDEXNOW_KEY || '').trim();
  const initialIndexNowKey = /^[a-zA-Z0-9-]{8,128}$/.test(envIndexNowKey)
    ? envIndexNowKey
    : crypto.randomBytes(16).toString('hex');

  const defaults: Record<string, string> = {
    siteName: 'مَعرِض',
    siteTagline: 'ألبومات وصور عربية عالية الدقة',
    siteDescription:
      'منصة عربية متخصصة في تصفح ألبومات الصور عالية الدقة، مع بحث فوري بالوسوم والتصنيفات وعارض ملء الشاشة سريع الاستجابة.',
    siteUrl: (process.env.PUBLIC_SITE_URL || 'https://mo7na.com/image').trim(),
    googleAnalyticsId: (process.env.GOOGLE_ANALYTICS_ID || 'G-XX9GDE0MBZ').trim(),
    googleSiteVerification: (
      process.env.GOOGLE_SITE_VERIFICATION || '77XWwglg4QAIaDxDASHdK7KJMZOoZZDb-xv4UbAKnlc'
    ).trim(),
    bingSiteVerification: (
      process.env.BING_SITE_VERIFICATION || '026021040CD7FAFD958F244344D9854A'
    ).trim(),
    indexNowEnabled: 'true',
    indexNowKey: initialIndexNowKey,
    albumsPerPage: '15',
    allowPublicUploads: 'false',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v);
  }

  // Backfill GA4 Measurement ID if currently empty in an existing database
  if (defaults.googleAnalyticsId) {
    db.prepare(
      "UPDATE site_settings SET value = ? WHERE key = 'googleAnalyticsId' AND TRIM(value) = ''"
    ).run(defaults.googleAnalyticsId);
  }
}

export function getSiteSettings(): SiteSettings {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as unknown as {
    key: string;
    value: string;
  }[];
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    siteName: map.siteName || 'مَعرِض',
    siteTagline: map.siteTagline || 'ألبومات وصور عربية عالية الدقة',
    siteDescription:
      map.siteDescription ||
      'منصة عربية متخصصة في تصفح ألبومات الصور عالية الدقة، مع بحث فوري بالوسوم والتصنيفات وعارض ملء الشاشة سريع الاستجابة.',
    siteUrl: map.siteUrl || 'https://mo7na.com/image',
    googleAnalyticsId: map.googleAnalyticsId || '',
    googleSiteVerification: map.googleSiteVerification || '',
    bingSiteVerification: map.bingSiteVerification || '',
    indexNowEnabled: map.indexNowEnabled !== 'false',
    indexNowKey: map.indexNowKey || '',
    albumsPerPage: Math.min(60, Math.max(6, Number(map.albumsPerPage) || 15)),
    allowPublicUploads: map.allowPublicUploads === 'true',
  };
}

export function updateSiteSettings(partial: Partial<SiteSettings>): SiteSettings {
  const upsert = db.prepare(
    'INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  if (typeof partial.siteName === 'string' && partial.siteName.trim()) {
    upsert.run('siteName', partial.siteName.trim());
  }
  if (typeof partial.siteTagline === 'string') {
    upsert.run('siteTagline', partial.siteTagline.trim());
  }
  if (typeof partial.siteDescription === 'string') {
    upsert.run('siteDescription', partial.siteDescription.trim());
  }
  if (typeof partial.siteUrl === 'string') {
    upsert.run('siteUrl', partial.siteUrl.trim().replace(/\/+$/, ''));
  }
  if (typeof partial.googleAnalyticsId === 'string') {
    upsert.run('googleAnalyticsId', partial.googleAnalyticsId.trim());
  }
  if (typeof partial.googleSiteVerification === 'string') {
    upsert.run('googleSiteVerification', partial.googleSiteVerification.trim());
  }
  if (typeof partial.bingSiteVerification === 'string') {
    upsert.run('bingSiteVerification', partial.bingSiteVerification.trim());
  }
  if (typeof partial.indexNowEnabled === 'boolean') {
    upsert.run('indexNowEnabled', partial.indexNowEnabled ? 'true' : 'false');
  }
  if (
    typeof partial.indexNowKey === 'string' &&
    /^[a-zA-Z0-9-]{8,128}$/.test(partial.indexNowKey.trim())
  ) {
    upsert.run('indexNowKey', partial.indexNowKey.trim());
  }
  if (typeof partial.albumsPerPage === 'number' && Number.isFinite(partial.albumsPerPage)) {
    upsert.run(
      'albumsPerPage',
      String(Math.min(60, Math.max(6, Math.round(partial.albumsPerPage))))
    );
  }
  if (typeof partial.allowPublicUploads === 'boolean') {
    upsert.run('allowPublicUploads', partial.allowPublicUploads ? 'true' : 'false');
  }

  return getSiteSettings();
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= datetime('now')").run();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO admin_sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول كمدير للوصول إلى هذه الصفحة' });
    return;
  }

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name as displayName
       FROM admin_sessions s
       INNER JOIN admin_users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > datetime('now')`
    )
    .get(token) as unknown as AdminUser | undefined;

  if (!row) {
    res.status(401).json({ error: 'انتهت جلسة الإدارة، يرجى تسجيل الدخول مجدداً' });
    return;
  }

  req.adminUser = row;
  next();
}
