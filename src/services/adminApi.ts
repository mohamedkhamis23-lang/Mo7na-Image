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
  albumsPerPage: number;
  allowPublicUploads: boolean;
}

export interface CategorySummary {
  id: number;
  name: string;
  albumCount: number;
  photoCount: number;
  totalViews: number;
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
}

export interface CreateAdminAlbumPayload {
  title: string;
  description: string;
  category: string;
  people: string;
  tags: string;
  featured?: boolean;
  files: File[];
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
  }) => {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.person) qs.set('person', params.person);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.featured) qs.set('featured', 'true');
    const qStr = qs.toString();
    return adminFetch<{ albums: GalleryAlbum[]; total: number }>(
      `/api/admin/albums${qStr ? `?${qStr}` : ''}`
    );
  },

  createAlbum: (payload: CreateAdminAlbumPayload) => {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('description', payload.description);
    form.append('category', payload.category);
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
      description?: string;
      category?: string;
      people?: string[] | string;
      featured?: boolean;
      rating?: number;
      coverImage?: string;
      tags?: string[] | string;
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

  // People / Models / Actors
  listPeople: () => adminFetch<{ people: PersonSummary[] }>('/api/admin/people'),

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

  listTags: () => adminFetch<{ tags: { tag: string; count: number }[] }>('/api/admin/tags'),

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

  listMedia: () => adminFetch<{ items: MediaFileItem[] }>('/api/admin/media'),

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

  getSettings: () => adminFetch<{ settings: SiteSettings }>('/api/admin/settings'),

  updateSettings: (payload: Partial<SiteSettings>) =>
    adminFetch<{ settings: SiteSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
