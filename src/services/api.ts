import type { GalleryAlbum, PersonSummary, SortMode } from '../types';
import type { SiteSettings } from './adminApi';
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

export interface AlbumsResponse {
  albums: GalleryAlbum[];
  total: number;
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
}

export async function fetchAlbums(params?: {
  q?: string;
  category?: string | null;
  tag?: string | null;
  person?: string | null;
  sort?: SortMode;
}): Promise<AlbumsResponse> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.category) qs.set('category', params.category);
  if (params?.tag) qs.set('tag', params.tag);
  if (params?.person) qs.set('person', params.person);
  if (params?.sort) qs.set('sort', params.sort);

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

export async function fetchPeople(): Promise<{ people: PersonSummary[] }> {
  const res = await fetch(withBase('/api/people'));
  if (!res.ok) {
    throw new Error('تعذر تحميل قائمة الشخصيات.');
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
