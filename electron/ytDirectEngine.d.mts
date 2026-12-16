import type { BackendKind, ChannelDetails, ShortVideoItem, VideoDetails, VideoInfo } from '../src/types/orca';

export function ytSearch(query: string, shortsOnly?: boolean): Promise<VideoInfo[]>;
export function ytPopular(region?: string, category?: string): Promise<VideoInfo[]>;
export function ytSuggestions(query: string): Promise<string[]>;
export function ytVideoDetails(videoId: string): Promise<VideoDetails>;
export function ytChannel(idOrHandle: string): Promise<ChannelDetails>;
export function ytShorts(page?: number): Promise<ShortVideoItem[]>;
export function testBackendInstance(
  kind: BackendKind,
  rawEntry: string
): Promise<{ entry: string; ok: boolean; status: number; latencyMs: number; error?: string }>;
