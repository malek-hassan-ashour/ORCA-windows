export type BackendKind = 'invidious' | 'yt2009' | 'piped' | 'typetype' | 'ytapilegacy';

export type VideoQuality = '360' | '480' | '720' | '1080';

export type AppLanguage = 'system' | 'en' | 'ar';

export type ConvertCodec = 'mpeg4' | 'mpeg4_360' | 'h263';

export interface VideoInfo {
  id: string;
  title: string;
  thumbnail: string;
  channel: string;
  channelIcon: string;
  channelId: string;
  duration: string;
  views: number;
  publishedAt: number | null; // epoch ms
  description?: string;
}

export interface CommentItem {
  author: string;
  thumbnail: string;
  content: string;
  publishedAt: number | null;
  authorId: string;
}

export interface VideoDetails extends VideoInfo {
  durationSeconds: number;
  likes: number;
  subscribers: number;
  url: string | null;
  related: VideoInfo[];
  comments: CommentItem[] | null;
}

export interface ChannelDetails {
  id: string;
  title: string;
  thumbnail: string;
  banner: string;
  description: string;
  subscribers: number;
  videos: VideoInfo[];
}

export interface ChannelSummary {
  id: string;
  title: string;
  thumbnail: string;
}

export interface ShortVideoItem {
  video: VideoInfo;
  durationSeconds: number;
  verifiedShort: boolean;
  regionCode: string;
  sourceBackend: string;
}

export interface Account {
  type: 'yt2009' | 'ytfixer';
  instanceUrl: string;
  token: string;
  channelTitle?: string;
  channelThumbnail?: string;
}

export interface AuthPrompt {
  instanceUrl: string;
  code: string;
  url: string;
  descriptionKey: 'auth_desc_yt2009' | 'auth_desc_ytfixer';
  rawPayload: string;
}

export interface RegionalPreferences {
  userCountry: string;
  countryName: string;
  detectionSource: 'auto_ip' | 'manual' | 'default';
  autoDetect: boolean;
  regionalEnabled: boolean;
  globalEnabled: boolean;
  lastUpdated: number;
}

export interface WatchHistoryEntry {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: string;
  category: string;
  watchedAt: number;
  watchDurationSeconds: number;
  completionPercentage: number;
}

export type InteractionType = 'like' | 'dislike' | 'share' | 'subscribe' | 'save';

export interface InteractionEntry {
  videoId: string;
  interactionType: InteractionType;
  channel: string;
  category: string;
  createdAt: number;
}

export interface DownloadRecord {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  quality: VideoQuality;
  backendHost: string;
  savedAt: number;
  filename: string;
  bytesEstimated?: number;
}

export interface InstanceDescriptor {
  id: string;
  kind: BackendKind;
  name: string;
  host: string;
  baseUrl: string;
  proxyUrl?: string;
  supportsAllQualities: boolean;
  supportsMetadata: boolean;
  supportsRegional: boolean;
  supportsConversion: boolean;
  supportsChannelApi: boolean;
}

export interface OrcaConfig {
  invidiousInstances: string[];
  yt2009Instances: string[];
  pipedInstances: string[];
  typeTypeInstances: string[];
  ytApiLegacyInstances: string[];
  preferredQuality: VideoQuality;
  updateInstancesFromUrl: boolean;
  instancesUpdateUrl: string;
  updateFrequency: 0 | 1 | 2 | 3; // 0=upon open, 1=daily, 2=every 2 days, 3=every 3 days
  lastUpdate: number;
  instancesVersion: number;
  useExternalPlayer: boolean;
  streamPlayback: boolean;
  convertVideos: boolean;
  convertCodec: ConvertCodec;
  asyncSetVideoUri: boolean;
  fullscreenRotateLandscape: boolean;
  hideShortsRecommendations: boolean;
  hideShortsSubscriptions: boolean;
  shortLengthSeconds: number;
  autoClearCache: boolean;
  lastCacheClear: number;
  downloadFolder: string;
  language: AppLanguage;
  shortsEnabled: boolean;
  shortsAutoplay: boolean;
  shortsPreloadNext: boolean;
  shortsDataSaver: boolean;
}

export type MainTab = 'home' | 'shorts' | 'explore' | 'subscriptions' | 'library';

export type ExploreCategory = 'local' | 'global' | 'music' | 'gaming' | 'movies' | 'tech';
export type ExploreSort = 'trending' | 'newest' | 'most_viewed';
export type HomeCategory = 'All' | 'Cinema' | 'Nature' | 'Sci-Fi' | 'Documentary' | 'Music' | 'Gaming' | 'Tech';
