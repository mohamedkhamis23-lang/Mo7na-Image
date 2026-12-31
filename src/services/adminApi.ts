import type { GalleryAlbum, PersonSummary, SortMode } from '../types';
import { withBase } from '../utils/paths';

const ADMIN_TOKEN_KEY = 'marid_admin_token';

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

export interface CategorySummary {
  id: number;
  name: string;
  albumCount: number;
  photoCount: number;
  totalViews: number;
  samples?: string[];
}

export interface AuditLogItem {
  id: number;
  adminUsername: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface MediaFileItem {
  name: string;
  url: string;
  sizeBytes: number;
  source: 'upload' | 'curated';
  inUse: boolean;
  modifiedAt: string;
}

export interface AdminOverviewResponse {
  totals: {
    totalAlbums: number;
    totalPhotos: number;
    totalViews: number;
    totalLikes: number;
    featuredAlbums: number;
    totalCategories: number;
    totalPeople: number;
    totalTags: number;
  };
  categories: CategorySummary[];
  topAlbums: {
    id: string;
    slug: string;
    title: string;
    coverImage: string;
    category: string;
    views: number;
    likes: number;
    rating: number;
    featured: number;
    publishedAt: string;
    photoCount: number;
  }[];
  recentAuditLogs: AuditLogItem[];
  storage: {
    uploadFilesCount: number;
    uploadBytes: number;
    dbSizeBytes: number;
    dbPath: string;
  };
  settings: SiteSettings;
  indexNow: IndexNowStatus;
}

export interface CreateAdminAlbumPayload {
  title: string;
  description: string;
  category: string;
  categories?: string[];
  people: string;
  tags: string;
  featured?: boolean;
  files: File[];
}

export interface ImportSourceOption {
  id: string;
  name: string;
  referer: string;
  description: string;
}

export interface ImportedArticleImage {
  url: string;
  fallbackUrl?: string;
  alt?: string;
  caption?: string;
  width?: number;
  height?: number;
  isFullRes?: boolean;
}

export type ImportDuplicateReason = 'source_url' | 'title' | 'in_progress';

export interface ImportDuplicateMatch {
  albumId?: string;
  jobId?: string;
  slug?: string;
  title: string;
  coverImage?: string;
  photoCount?: number;
  sourceUrl?: string;
  matchedBy: ImportDuplicateReason[];
  createdAt: number;
}

export interface ImportDuplicateReport {
  isDuplicate: boolean;
  reasons: ImportDuplicateReason[];
  matches: ImportDuplicateMatch[];
}

export interface ImportPreviewResult {
  source: string;
  sourceUrl: string;
  postId?: string;
  title: string;
  description: string;
  publishedAt: string;
  ogImage: string;
  categories: string[];
  tags: string[];
  images: ImportedArticleImage[];
  suggestedCategory: string;
  suggestedCategories?: string[];
  suggestedPeople: string[];
  duplicate: ImportDuplicateReport;
}

export interface DiscoveredArchiveLink {
  url: string;
  title: string;
  duplicate: ImportDuplicateReport;
}

export interface DiscoverArchiveLinksResult {
  sourceUrl: string;
  pagesScanned: number;
  nextPageUrl?: string;
  links: DiscoveredArchiveLink[];
}

export type ImportJobStage =
  | 'queued'
  | 'scraping'
  | 'downloading'
  | 'saving'
  | 'completed'
  | 'failed';

export interface ImportJobRecord {
  id: string;
  sourceId: string;
  sourceUrl: string;
  title: string;
  coverImage?: string;
  category: string;
  people: string[];
  tags: string[];
  totalImages: number;
  downloadedImages: number;
  failedImages: number;
  albumId?: string;
  albumSlug?: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: ImportJobStage;
  progress: number;
  isDuplicate: boolean;
  duplicateOfAlbumId?: string;
  errorMessage?: string;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
}

export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function adminFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(withBase(url), { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'حدث خطأ أثناء التواصل مع الخادم.');
  }
  return data as T;
}

export const adminApi = {
  login: (username: string, password: string) =>
    adminFetch<{ token: string; expiresAt: string; user: AdminUser }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    adminFetch<{ ok: boolean }>('/api/admin/logout', {
      method: 'POST',
    }),

  me: () => adminFetch<{ user: AdminUser }>('/api/admin/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    adminFetch<{ ok: boolean }>('/api/admin/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getOverview: () => adminFetch<AdminOverviewResponse>('/api/admin/overview'),

  listAlbums: (params?: {
    q?: string;
    category?: string;
    person?: string;
    sort?: SortMode;
    featured?: boolean;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.person) qs.set('person', params.person);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.featured) qs.set('featured', 'true');
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const qStr = qs.toString();
    return adminFetch<{
      albums: GalleryAlbum[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      hasMore: boolean;
    }>(`/api/admin/albums${qStr ? `?${qStr}` : ''}`);
  },

  getAlbum: (id: string) =>
    adminFetch<{ album: GalleryAlbum }>(`/api/admin/albums/${encodeURIComponent(id)}`),

  createAlbum: (payload: CreateAdminAlbumPayload) => {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('description', payload.description);
    form.append('category', payload.category);
    if (payload.categories && payload.categories.length > 0) {
      form.append('categories', payload.categories.join('، '));
    }
    form.append('people', payload.people);
    form.append('tags', payload.tags);
    form.append('featured', payload.featured ? 'true' : 'false');
    for (const file of payload.files) {
      form.append('photos', file);
    }
    return adminFetch<{ album: GalleryAlbum }>('/api/admin/albums', {
      method: 'POST',
      body: form,
    });
  },

  updateAlbum: (
    id: string,
    payload: {
      title?: string;
      slug?: string;
      description?: string;
      category?: string;
      categories?: string[] | string;
      people?: string[] | string;
      featured?: boolean;
      rating?: number;
      coverImage?: string;
      sourceWebsite?: string;
      sourceUrl?: string;
      tags?: string[] | string;
      photoCaptions?: Record<string, string>;
    }
  ) =>
    adminFetch<{ album: GalleryAlbum }>(`/api/admin/albums/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  addPhotosToAlbum: (id: string, files: File[]) => {
    const form = new FormData();
    for (const f of files) form.append('photos', f);
    return adminFetch<{ album: GalleryAlbum }>(
      `/api/admin/albums/${encodeURIComponent(id)}/photos`,
      { method: 'POST', body: form }
    );
  },

  deletePhotoFromAlbum: (albumId: string, photoId: string) =>
    adminFetch<{ album: GalleryAlbum }>(
      `/api/admin/albums/${encodeURIComponent(albumId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE' }
    ),

  deleteAlbum: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/albums/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // People / Models / Actors (Paginated)
  listPeople: (params?: { q?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const qStr = qs.toString();
    return adminFetch<{
      people: PersonSummary[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      hasMore: boolean;
    }>(`/api/admin/people${qStr ? `?${qStr}` : ''}`);
  },

  createPerson: (name: string, bio = '') =>
    adminFetch<{ person: PersonSummary; people: PersonSummary[] }>('/api/admin/people', {
      method: 'POST',
      body: JSON.stringify({ name, bio }),
    }),

  updatePerson: (id: number, payload: { name?: string; bio?: string; avatar?: string }) =>
    adminFetch<{ person: PersonSummary; people: PersonSummary[] }>(`/api/admin/people/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deletePerson: (id: number) =>
    adminFetch<{ ok: boolean; people: PersonSummary[] }>(`/api/admin/people/${id}`, {
      method: 'DELETE',
    }),

  listCategories: () => adminFetch<{ categories: CategorySummary[] }>('/api/admin/categories'),

  createCategory: (name: string) =>
    adminFetch<{ category: CategorySummary; categories: CategorySummary[] }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify({ name }) }
    ),

  renameCategory: (id: number, name: string) =>
    adminFetch<{ category: CategorySummary; categories: CategorySummary[] }>(
      `/api/admin/categories/${id}`,
      { method: 'PUT', body: JSON.stringify({ name }) }
    ),

  deleteCategory: (id: number) =>
    adminFetch<{ ok: boolean; categories: CategorySummary[] }>(`/api/admin/categories/${id}`, {
      method: 'DELETE',
    }),

  listTags: (params?: { q?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const qStr = qs.toString();
    return adminFetch<{
      tags: { tag: string; count: number }[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      hasMore: boolean;
    }>(`/api/admin/tags${qStr ? `?${qStr}` : ''}`);
  },

  renameTag: (oldTag: string, newTag: string) =>
    adminFetch<{ ok: boolean; affected: number; tags: { tag: string; count: number }[] }>(
      `/api/admin/tags/${encodeURIComponent(oldTag)}`,
      { method: 'PUT', body: JSON.stringify({ newTag }) }
    ),

  deleteTag: (tag: string) =>
    adminFetch<{ ok: boolean; removed: number; tags: { tag: string; count: number }[] }>(
      `/api/admin/tags/${encodeURIComponent(tag)}`,
      { method: 'DELETE' }
    ),

  listMedia: (params?: { q?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const qStr = qs.toString();
    return adminFetch<{
      items: MediaFileItem[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      hasMore: boolean;
    }>(`/api/admin/media${qStr ? `?${qStr}` : ''}`);
  },

  uploadMedia: (files: File[]) => {
    const form = new FormData();
    for (const f of files) form.append('photos', f);
    return adminFetch<{ uploaded: { name: string; url: string; sizeBytes: number }[] }>(
      '/api/admin/media/upload',
      { method: 'POST', body: form }
    );
  },

  deleteMedia: (filename: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/media/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
    }),

  getSettings: () =>
    adminFetch<{ settings: SiteSettings; indexNow: IndexNowStatus }>('/api/admin/settings'),

  updateSettings: (payload: Partial<SiteSettings>) =>
    adminFetch<{ settings: SiteSettings; indexNow: IndexNowStatus }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  submitIndexNow: () =>
    adminFetch<{
      result: { ok: boolean; submittedCount: number; message: string };
      indexNow: IndexNowStatus;
    }>('/api/admin/indexnow/submit', {
      method: 'POST',
    }),

  regenerateIndexNowKey: () =>
    adminFetch<{ key: string; indexNow: IndexNowStatus }>('/api/admin/indexnow/regenerate-key', {
      method: 'POST',
    }),

  importer: {
    sources: () => adminFetch<{ sources: ImportSourceOption[] }>('/api/admin/import/sources'),

    preview: (payload: { source: string; url: string; html?: string }) =>
      adminFetch<{ preview: ImportPreviewResult }>('/api/admin/import/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    discoverLinks: (payload: { source: string; url: string; maxPages?: number }) =>
      adminFetch<DiscoverArchiveLinksResult>('/api/admin/import/discover-links', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    checkDuplicates: (urls: string[]) =>
      adminFetch<{
        total: number;
        duplicateCount: number;
        results: { url: string; duplicate: ImportDuplicateReport }[];
      }>('/api/admin/import/check-duplicates', {
        method: 'POST',
        body: JSON.stringify({ urls }),
      }),

    startJob: (payload: {
      source: string;
      url: string;
      html?: string;
      title?: string;
      description?: string;
      publishedAt?: string;
      useOriginalDate?: boolean;
      category?: string;
      categories?: string[];
      defaultCategory?: string;
      mapCategoryToPeople?: boolean;
      people?: string[];
      tags?: string[];
      coverImageUrl?: string;
      images?: ImportedArticleImage[];
      featured?: boolean;
      allowDuplicate?: boolean;
    }) =>
      adminFetch<{ job: ImportJobRecord }>('/api/admin/import/jobs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    startBatchJobs: (payload: {
      source: string;
      urls: string[];
      skipDuplicates?: boolean;
      defaultCategory?: string;
      mapCategoryToPeople?: boolean;
      useOriginalDate?: boolean;
      featured?: boolean;
      people?: string[];
      tags?: string[];
    }) =>
      adminFetch<{
        queued: ImportJobRecord[];
        skippedDuplicates: { url: string; duplicate: ImportDuplicateReport }[];
        errors: { url: string; error: string }[];
      }>('/api/admin/import/jobs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    startBatchItems: (
      items: {
        source: string;
        url: string;
        title?: string;
        description?: string;
        publishedAt?: string;
        useOriginalDate?: boolean;
        category?: string;
        categories?: string[];
        people?: string[];
        tags?: string[];
        coverImageUrl?: string;
        images?: ImportedArticleImage[];
        featured?: boolean;
        allowDuplicate?: boolean;
      }[]
    ) =>
      adminFetch<{
        queued: ImportJobRecord[];
        skippedDuplicates: { url: string; duplicate: ImportDuplicateReport }[];
        errors: { url: string; error: string }[];
      }>('/api/admin/import/jobs', {
        method: 'POST',
        body: JSON.stringify({ items }),
      }),

    listJobs: (limit = 100) =>
      adminFetch<{ jobs: ImportJobRecord[] }>(`/api/admin/import/jobs?limit=${limit}`),

    retryJob: (id: string) =>
      adminFetch<{ job: ImportJobRecord }>(
        `/api/admin/import/jobs/${encodeURIComponent(id)}/retry`,
        { method: 'POST' }
      ),

    clearFinishedJobs: () =>
      adminFetch<{ ok: boolean; removed: number }>('/api/admin/import/jobs/clear-finished', {
        method: 'POST',
      }),

    deleteJob: (id: string) =>
      adminFetch<{ deleted: boolean; id: string }>(
        `/api/admin/import/jobs/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      ),

    proxyImageUrl: (imageUrl: string, source = 'fngml.com') => {
      const token = getAdminToken() || '';
      const qs = new URLSearchParams({
        url: imageUrl,
        source,
        token,
      });
      return withBase(`/api/admin/import/proxy-image?${qs.toString()}`);
    },
  },
};
