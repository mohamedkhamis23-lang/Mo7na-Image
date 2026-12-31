import type {
  AlbumComment,
  AlbumReactions,
  DiscoverPayload,
  ExplorePhotoItem,
  FollowUpdateItem,
  GalleryAlbum,
  PersonSummary,
  ReactionKey,
  SortMode,
} from '../types';
import { getAdminToken, type CategorySummary, type SiteSettings } from './adminApi';
import { withBase } from '../utils/paths';

export interface PublicSettingsResponse {
  settings: SiteSettings;
  categories: string[];
}

export async function fetchPublicSettings(): Promise<PublicSettingsResponse> {
  const res = await fetch(withBase('/api/settings'));
  if (!res.ok) {
    throw new Error('تعذر تحميل إعدادات الموقع.');
  }
  return res.json();
}

export async function fetchCategories(): Promise<{ categories: CategorySummary[] }> {
  const res = await fetch(withBase('/api/categories'));
  if (!res.ok) {
    throw new Error('تعذر تحميل التصنيفات.');
  }
  return res.json();
}

export interface AlbumsResponse {
  albums: GalleryAlbum[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  stats: {
    albums: number;
    photos: number;
    tags: number;
    people: number;
  };
}

export interface AlbumDetailResponse {
  album: GalleryAlbum;
  related: GalleryAlbum[];
  reactions?: AlbumReactions;
  comments?: AlbumComment[];
}

export async function fetchAlbums(params?: {
  q?: string;
  category?: string | null;
  tag?: string | null;
  person?: string | null;
  sort?: SortMode;
  featured?: boolean;
  minPhotos?: number;
  ids?: string[];
  page?: number;
  limit?: number;
}): Promise<AlbumsResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.category) qs.set('category', params.category);
  if (params?.tag) qs.set('tag', params.tag);
  if (params?.person) qs.set('person', params.person);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.featured) qs.set('featured', 'true');
  if (params?.minPhotos) qs.set('minPhotos', String(params.minPhotos));
  if (params?.ids && params.ids.length > 0) qs.set('ids', params.ids.join(','));
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));

  const query = qs.toString();
  const res = await fetch(withBase(`/api/albums${query ? `?${query}` : ''}`));
  if (!res.ok) {
    throw new Error('تعذر تحميل الألبومات من الخادم.');
  }
  return res.json();
}

export async function fetchAlbumBySlug(slug: string): Promise<AlbumDetailResponse> {
  const res = await fetch(withBase(`/api/albums/${encodeURIComponent(slug)}`));
  if (!res.ok) {
    throw new Error('تعذر العثور على الألبوم المطلوب.');
  }
  return res.json();
}

export interface PaginatedPeopleResponse {
  people: PersonSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export async function fetchPeople(params?: {
  q?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedPeopleResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  const res = await fetch(withBase(`/api/people${query ? `?${query}` : ''}`));
  if (!res.ok) {
    throw new Error('تعذر تحميل قائمة الشخصيات.');
  }
  return res.json();
}

export interface PaginatedTagsResponse {
  tags: { tag: string; count: number }[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export async function fetchTags(params?: {
  q?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedTagsResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  const res = await fetch(withBase(`/api/tags${query ? `?${query}` : ''}`));
  if (!res.ok) {
    throw new Error('تعذر تحميل الوسوم.');
  }
  return res.json();
}

export async function toggleAlbumLike(
  albumId: string,
  liked: boolean
): Promise<{ id: string; likes: number; rating: number }> {
  const res = await fetch(withBase(`/api/albums/${encodeURIComponent(albumId)}/like`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ liked }),
  });
  if (!res.ok) {
    throw new Error('تعذر تحديث التقييم.');
  }
  return res.json();
}

export async function fetchDiscover(): Promise<DiscoverPayload> {
  const res = await fetch(withBase('/api/discover'));
  if (!res.ok) {
    throw new Error('تعذر تحميل مختارات الاستكشاف.');
  }
  return res.json();
}

export async function fetchRecommendations(payload: {
  seedAlbumIds: string[];
  excludeIds?: string[];
  people?: string[];
  limit?: number;
}): Promise<{ items: GalleryAlbum[]; reasonAlbumTitle: string | null }> {
  const res = await fetch(withBase('/api/recommendations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('تعذر تحميل التوصيات المخصصة.');
  }
  return res.json();
}

export async function fetchRandomAlbum(excludeId?: string): Promise<{ album: GalleryAlbum }> {
  const qs = excludeId ? `?exclude=${encodeURIComponent(excludeId)}` : '';
  const res = await fetch(withBase(`/api/albums/random${qs}`));
  if (!res.ok) {
    throw new Error('لا توجد ألبومات متاحة حالياً.');
  }
  return res.json();
}

export async function fetchFollowUpdates(payload: {
  people: string[];
  categories: string[];
}): Promise<{ items: FollowUpdateItem[] }> {
  const res = await fetch(withBase('/api/updates'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('تعذر فحص التحديثات.');
  }
  return res.json();
}

export async function fetchExplorePhotos(limit = 40): Promise<{ items: ExplorePhotoItem[] }> {
  const res = await fetch(withBase(`/api/explore-photos?limit=${limit}`));
  if (!res.ok) {
    throw new Error('تعذر تحميل عرض الصور السريع.');
  }
  return res.json();
}

export async function toggleAlbumReactionApi(
  albumId: string,
  reaction: ReactionKey,
  action: 'add' | 'remove'
): Promise<{ reactions: AlbumReactions }> {
  const res = await fetch(withBase(`/api/albums/${encodeURIComponent(albumId)}/reactions`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reaction, action }),
  });
  if (!res.ok) {
    throw new Error('تعذر تحديث التفاعل.');
  }
  return res.json();
}

export async function addAlbumCommentApi(
  albumId: string,
  payload: { author?: string; content: string }
): Promise<{ comment: AlbumComment }> {
  const res = await fetch(withBase(`/api/albums/${encodeURIComponent(albumId)}/comments`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'تعذر نشر التعليق.');
  }
  return res.json();
}

export async function deleteAlbumCommentApi(commentId: number): Promise<void> {
  const token = getAdminToken();
  const res = await fetch(withBase(`/api/admin/comments/${commentId}`), {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('تعذر حذف التعليق.');
  }
}

export function trackAnalyticsEvent(payload: {
  eventType: string;
  albumId?: string;
  query?: string;
}): void {
  try {
    fetch(withBase('/api/analytics/track'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}
