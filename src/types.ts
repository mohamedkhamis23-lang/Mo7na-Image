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
  creator: {
    name: string;
    handle: string;
    verified?: boolean;
  };
  views: number;
  likes: number;
  rating: number; // percentage e.g. 96
  publishedAt: string; // ISO date
  featured?: boolean;
  isUserCreated?: boolean;
  photos: PhotoItem[];
}

export type SortMode = 'popular' | 'newest' | 'top-rated' | 'trending';
export type ViewMode = 'grid-dense' | 'grid-editorial';
export type ActiveTab = 'discover' | 'categories' | 'creators' | 'favorites' | 'admin';
