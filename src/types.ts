export interface PhotoItem {
  id: string;
  src: string;
  caption: string;
  width: number;
  height: number;
  aspectRatio: 'portrait' | 'landscape' | 'square';
  camera?: string;
  location?: string;
}

export interface GalleryAlbum {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImage: string;
  category: string;
  tags: string[];
  people: string[];
  views: number;
  likes: number;
  rating: number; // percentage e.g. 96
  publishedAt: string; // ISO date
  featured?: boolean;
  isUserCreated?: boolean;
  photos: PhotoItem[];
}

export interface PersonSummary {
  id: number;
  name: string;
  bio: string;
  avatar: string;
  albumCount: number;
  photoCount: number;
  totalViews: number;
  avgRating: number;
  samples: string[];
}

export type SortMode = 'popular' | 'newest' | 'top-rated' | 'trending';
export type ViewMode = 'grid-dense' | 'grid-editorial';
export type ActiveTab = 'discover' | 'categories' | 'people' | 'favorites' | 'admin';
