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
  categories?: string[];
  tags: string[];
  people: string[];
  views: number;
  likes: number;
  rating: number; // percentage e.g. 96
  publishedAt: string; // ISO date
  featured?: boolean;
  isUserCreated?: boolean;
  sourceWebsite?: string;
  sourceUrl?: string;
  photoCount?: number;
  photos: PhotoItem[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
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

export type ReactionKey = 'amazing' | 'creative' | 'quality' | 'loved';

export type AlbumReactions = Record<ReactionKey, number>;

export interface AlbumComment {
  id: number;
  albumId: string;
  author: string;
  content: string;
  createdAt: string;
}

export interface ExplorePhotoItem {
  photo: PhotoItem;
  albumId: string;
  albumSlug: string;
  albumTitle: string;
  albumCategory: string;
  albumPhotoCount: number;
  photoIndex: number;
  people: string[];
}

export interface UpcomingDrop {
  id: string;
  slug: string;
  title: string;
  category: string;
  people: string[];
  scheduledAt: string;
  coverImage: string;
}

export interface DiscoverPayload {
  day: string;
  albumOfTheDay: GalleryAlbum | null;
  trending: GalleryAlbum[];
  recentlyAdded: GalleryAlbum[];
  bigCollections: GalleryAlbum[];
  upcomingDrops: UpcomingDrop[];
  popularPeople: PersonSummary[];
}

export interface FollowUpdateItem {
  kind: 'person' | 'category';
  name: string;
  albumCount: number;
  latestAlbum?: {
    id: string;
    slug: string;
    title: string;
    coverImage: string;
    publishedAt: string;
  };
}

export interface ViewingProgressEntry {
  albumId: string;
  slug: string;
  title: string;
  coverImage: string;
  lastPhotoIndex: number;
  totalPhotos: number;
  percent: number;
  lastViewedAt: string;
}

export type ViewingProgressMap = Record<string, ViewingProgressEntry>;

export interface ExplorerStats {
  streakDays: number;
  longestStreak: number;
  lastActiveDay: string;
  todayDay: string;
  todayAlbumsViewed: number;
  dailyGoal: number;
  totalAlbumsViewed: number;
  totalPhotosViewed: number;
  completedAlbumIds: string[];
  exploreFeedSessions: number;
}

export interface FollowedEntityEntry {
  name: string;
  lastSeenAlbumCount: number;
  followedAt: string;
}

export type SortMode = 'popular' | 'newest' | 'top-rated' | 'trending';
export type ViewMode = 'grid-dense' | 'grid-editorial';
export type ActiveTab = 'discover' | 'categories' | 'people' | 'favorites' | 'admin';
