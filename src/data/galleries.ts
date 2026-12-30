import { GalleryAlbum } from '../types';

export const CATEGORIES: string[] = [
  'عمارة وتراث',
  'طبيعة وصحراء',
  'أزياء وبورتريه',
  'مدن وليالي',
  'فن وخط عربي',
  'تصميم داخلي',
  'سفر وبحار',
  'ضيافة وتفاصيل',
];

export const INITIAL_ALBUMS: GalleryAlbum[] = [];

export function extractPopularTags(albums: GalleryAlbum[]): string[] {
  const counts = new Map<string, number>();
  for (const album of albums) {
    for (const tag of album.tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag);
}
