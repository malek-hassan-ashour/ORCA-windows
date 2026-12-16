import type {
  ChannelDetails,
  CommentItem,
  ConvertCodec,
  OrcaConfig,
  ShortVideoItem,
  VideoDetails,
  VideoInfo,
  VideoQuality
} from '../types/orca';
import { orcaDb } from '../storage/orcaDb';
import { parseDurationSeconds } from '../utils/orcaUtils';
import {
  type BackendClient,
  createInvidiousClient,
  createPipedClient,
  createTypeTypeClient,
  createYt2009Client,
  createYtApiLegacyClient,
  deduplicateShorts,
  SORT_MODES
} from './backends';
import { ContentUnavailableError, DeadInstanceError, fetchDirectYt } from './httpProxy';

export interface InstanceNoticeHandlers {
  onDeadInstance?: (host: string) => void;
  onConnectionError?: () => void;
}

class BackendManager {
  private metadataInstances: BackendClient[] = [];
  private videoInstances: BackendClient[] = [];
  private hqInstances: BackendClient[] = [];
  private conversionInstances: BackendClient[] = [];
  private channelApiInstances: BackendClient[] = [];
  private regionalInstances: BackendClient[] = [];
  private notices: InstanceNoticeHandlers = {};

  constructor() {
    this.reloadInstances();
  }

  setNoticeHandlers(handlers: InstanceNoticeHandlers): void {
    this.notices = handlers;
  }

  reloadInstances(configInput?: OrcaConfig): void {
    const config = configInput ?? orcaDb.getConfig();
    this.metadataInstances = [];
    this.videoInstances = [];
    this.hqInstances = [];
    this.conversionInstances = [];
    this.channelApiInstances = [];
    this.regionalInstances = [];

    for (const url of config.invidiousInstances) {
      if (!url.trim()) continue;
      const client = createInvidiousClient(url.trim());
      this.metadataInstances.push(client);
      this.videoInstances.push(client);
      this.regionalInstances.push(client);
    }

    for (const url of config.yt2009Instances) {
      if (!url.trim()) continue;
      const client = createYt2009Client(url.trim());
      this.videoInstances.push(client);
      this.hqInstances.push(client);
      this.conversionInstances.push(client);
      this.channelApiInstances.push(client);
    }

    for (const entry of config.pipedInstances) {
      if (!entry.trim()) continue;
      const [base, proxy] = entry.split(',', 2).map((s) => s.trim());
      if (!base) continue;
      const client = createPipedClient(base, proxy);
      this.metadataInstances.push(client);
      this.videoInstances.push(client);
      this.regionalInstances.push(client);
    }

    for (const url of config.typeTypeInstances) {
      if (!url.trim()) continue;
      const client = createTypeTypeClient(url.trim());
      this.metadataInstances.push(client);
      this.videoInstances.push(client);
      this.hqInstances.push(client);
      this.channelApiInstances.push(client);
    }

    for (const url of config.ytApiLegacyInstances) {
      if (!url.trim()) continue;
      const client = createYtApiLegacyClient(url.trim());
      this.metadataInstances.push(client);
      this.videoInstances.push(client);
      this.hqInstances.push(client);
      this.conversionInstances.push(client);
    }
  }

  hasRegionalInstances(): boolean {
    return this.regionalInstances.length > 0;
  }

  hasChannelApiInstances(): boolean {
    return this.channelApiInstances.length > 0;
  }

  getAllVideoInstanceDescriptors(): BackendClient[] {
    this.reloadInstances();
    const seen = new Set<string>();
    const out: BackendClient[] = [];
    for (const inst of [...this.videoInstances, ...this.hqInstances]) {
      if (!seen.has(inst.host)) {
        seen.add(inst.host);
        out.push(inst);
      }
    }
    return out;
  }

  private shuffled<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  private removeDeadInstance(inst: BackendClient): void {
    const host = inst.host;
    this.notices.onDeadInstance?.(host);
    const keep = (c: BackendClient) => c.host !== host;
    this.metadataInstances = this.metadataInstances.filter(keep);
    this.videoInstances = this.videoInstances.filter(keep);
    this.hqInstances = this.hqInstances.filter(keep);
    this.conversionInstances = this.conversionInstances.filter(keep);
    this.channelApiInstances = this.channelApiInstances.filter(keep);
    this.regionalInstances = this.regionalInstances.filter(keep);
  }

  private async withMetadataFailover<T>(
    poolSource: () => BackendClient[],
    fn: (client: BackendClient) => Promise<T>,
    allowEmptyReload = true
  ): Promise<{ result: T; client: BackendClient }> {
    let pool = this.shuffled(poolSource());
    if (pool.length === 0 && allowEmptyReload) {
      this.reloadInstances();
      pool = this.shuffled(poolSource());
    }
    if (pool.length === 0) throw new Error('No backend instances configured');

    let lastError: unknown = null;
    for (const client of pool) {
      try {
        const result = await fn(client);
        return { result, client };
      } catch (err) {
        if (err instanceof ContentUnavailableError) throw err;
        lastError = err;
        if (err instanceof DeadInstanceError) {
          this.removeDeadInstance(client);
        }
      }
    }

    if (poolSource().length === 0) {
      this.reloadInstances();
      this.notices.onConnectionError?.();
    }
    throw lastError instanceof Error ? lastError : new Error('All backend instances failed');
  }

  private directFallbackClient(): BackendClient {
    return {
      kind: 'invidious',
      name: 'YouTube Direct',
      host: 'youtube.com',
      baseUrl: 'https://www.youtube.com',
      supportsAllQualities: false,
      supportsMetadata: true,
      supportsRegional: false,
      supportsConversion: false,
      supportsChannelApi: false,
      getVideoUrl: async () => {
        throw new Error('Embed playback fallback');
      }
    };
  }

  async getPopularVideos(): Promise<VideoInfo[]> {
    const ytApiPool = this.metadataInstances.filter((c) => c.kind === 'ytapilegacy');
    if (ytApiPool.length > 0) {
      try {
        const { result } = await this.withMetadataFailover(
          () => this.metadataInstances.filter((c) => c.kind === 'ytapilegacy'),
          (c) => (c.getPopularVideos ? c.getPopularVideos() : Promise.reject(new Error('Unsupported')))
        );
        if (result && result.length > 0) return result;
      } catch {
        // Fallback
      }
    }

    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getPopularVideos)),
        async (c) => {
          const list = await c.getPopularVideos!();
          if (!list || list.length === 0) throw new Error('Empty popular feed');
          return list;
        }
      );
      if (result.length > 0) return result;
    } catch {
      // Fallback to direct YouTube server engine
    }

    const direct = await fetchDirectYt<{ videos: VideoInfo[] }>('/api/yt/popular?category=local');
    return direct.videos ?? [];
  }

  async search(query: string): Promise<VideoInfo[]> {
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.search)),
        async (c) => {
          const list = await c.search!(query);
          if (!list || list.length === 0) throw new Error('Empty search results');
          return list;
        }
      );
      if (result.length > 0) return result;
    } catch {
      // Fallback to direct YouTube search engine
    }
    const direct = await fetchDirectYt<{ videos: VideoInfo[] }>(`/api/yt/search?q=${encodeURIComponent(query)}`);
    return direct.videos ?? [];
  }

  async searchSuggestions(query: string): Promise<string[]> {
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.searchSuggestions)),
        (c) => c.searchSuggestions!(query)
      );
      if (result.length > 0) return result;
    } catch {
      // Fallback
    }
    try {
      const direct = await fetchDirectYt<{ suggestions: string[] }>(`/api/yt/suggestions?q=${encodeURIComponent(query)}`);
      return direct.suggestions ?? [];
    } catch {
      return [];
    }
  }

  async getVideoDetails(id: string): Promise<{ video: VideoDetails; client: BackendClient }> {
    try {
      const { result, client } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getVideo)),
        (c) => c.getVideo!(id)
      );
      return { video: result, client };
    } catch {
      const direct = await fetchDirectYt<{ video: VideoDetails }>(`/api/yt/video/${encodeURIComponent(id)}`);
      return { video: direct.video, client: this.directFallbackClient() };
    }
  }

  async getRelated(id: string): Promise<VideoInfo[]> {
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getRelated)),
        (c) => c.getRelated!(id)
      );
      if (result.length > 0) return result;
    } catch {
      // Fallback
    }
    try {
      const direct = await fetchDirectYt<{ video: VideoDetails }>(`/api/yt/video/${encodeURIComponent(id)}`);
      return direct.video?.related ?? [];
    } catch {
      return [];
    }
  }

  async getComments(id: string): Promise<CommentItem[]> {
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getComments)),
        (c) => c.getComments!(id)
      );
      return result;
    } catch {
      return [];
    }
  }

  async getChannel(id: string): Promise<ChannelDetails> {
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getChannel)),
        (c) => c.getChannel!(id)
      );
      return result;
    } catch {
      const direct = await fetchDirectYt<{ channel: ChannelDetails }>(`/api/yt/channel/${encodeURIComponent(id)}`);
      return direct.channel;
    }
  }

  async getChannelVideos(id: string, sort: number): Promise<VideoInfo[]> {
    if (this.channelApiInstances.length > 0) {
      try {
        const { result } = await this.withMetadataFailover(
          () => this.channelApiInstances,
          (c) => c.getChannelVideos!(id, sort)
        );
        if (result && result.length > 0) return result;
      } catch {
        // Fallback to metadata channel videos
      }
    }
    try {
      const { result } = await this.withMetadataFailover(
        () => this.metadataInstances.filter((c) => Boolean(c.getChannelVideos)),
        (c) => c.getChannelVideos!(id, sort)
      );
      if (result.length > 0) return result;
    } catch {
      // Fallback to direct YouTube channel videos
    }
    const direct = await fetchDirectYt<{ channel: ChannelDetails }>(`/api/yt/channel/${encodeURIComponent(id)}`);
    const vids = direct.channel?.videos ?? [];
    if (sort === 1) return [...vids].sort((a, b) => b.views - a.views);
    return vids;
  }

  async resolveStreamUrl(
    videoId: string,
    requestedQuality: VideoQuality,
    options?: {
      preferInstanceHost?: string;
      convertVideos?: boolean;
      convertCodec?: ConvertCodec;
      durationSeconds?: number;
      onAttempt?: (client: BackendClient) => void;
    }
  ): Promise<{ url: string; client: BackendClient; actualQuality: VideoQuality; message?: string }> {
    const config = orcaDb.getConfig();
    if (this.videoInstances.length === 0) {
      this.reloadInstances(config);
    }

    let quality: VideoQuality = requestedQuality;
    let infoMessage: string | undefined;

    if (options?.durationSeconds && options.durationSeconds > 3600 && quality !== '360') {
      quality = '360';
      infoMessage = 'long_360';
    }

    if (options?.preferInstanceHost) {
      const all = this.getAllVideoInstanceDescriptors();
      const target = all.find((c) => c.host === options.preferInstanceHost);
      if (target) {
        options.onAttempt?.(target);
        const effQuality = !target.supportsAllQualities && quality !== '360' ? '360' : quality;
        const url =
          options.convertVideos && target.supportsConversion && target.getConvUrl
            ? await target.getConvUrl(videoId, options.convertCodec ?? config.convertCodec)
            : await target.getVideoUrl(videoId, effQuality);
        return {
          url,
          client: target,
          actualQuality: effQuality,
          message: effQuality !== quality ? 'no_quality' : infoMessage
        };
      }
    }

    if (options?.convertVideos && this.conversionInstances.length > 0) {
      for (const client of this.shuffled(this.conversionInstances)) {
        options.onAttempt?.(client);
        try {
          const url = await client.getConvUrl!(videoId, options.convertCodec ?? config.convertCodec);
          return { url, client, actualQuality: '360', message: infoMessage };
        } catch (err) {
          if (err instanceof ContentUnavailableError) throw err;
          if (err instanceof DeadInstanceError) this.removeDeadInstance(client);
        }
      }
    }

    const tryPool = async (q: VideoQuality) => {
      const pool = q === '360' ? this.videoInstances : this.hqInstances;
      const list = this.shuffled(pool);
      if (list.length === 0) return null;
      let lastErr: unknown = null;
      for (const client of list) {
        options?.onAttempt?.(client);
        try {
          const url = await client.getVideoUrl(videoId, q);
          return { url, client, actualQuality: q };
        } catch (err) {
          if (err instanceof ContentUnavailableError) throw err;
          lastErr = err;
          if (err instanceof DeadInstanceError) this.removeDeadInstance(client);
        }
      }
      if (lastErr) throw lastErr;
      return null;
    };

    try {
      const primary = await tryPool(quality);
      if (primary) return { ...primary, message: infoMessage };
    } catch (err) {
      if (err instanceof ContentUnavailableError || quality === '360') throw err;
    }

    if (quality !== '360') {
      const fallback = await tryPool('360');
      if (fallback) {
        return { ...fallback, message: 'no_quality' };
      }
    }

    this.reloadInstances();
    throw new Error('All instances failed to provide video stream.');
  }

  async fetchRegionalTrending(regionCode: string, category: string): Promise<{ videos: VideoInfo[]; usedSource: string | null }> {
    if (this.regionalInstances.length === 0) {
      this.reloadInstances();
    }
    for (const inst of this.shuffled(this.regionalInstances)) {
      try {
        const list = await inst.getRegionalTrending?.(regionCode, category);
        if (list && list.length > 0) {
          return { videos: list, usedSource: `${inst.name}:${inst.host}` };
        }
      } catch (err) {
        if (err instanceof DeadInstanceError) this.removeDeadInstance(inst);
      }
    }
    try {
      const direct = await fetchDirectYt<{ videos: VideoInfo[] }>(
        `/api/yt/popular?region=${encodeURIComponent(regionCode)}&category=${encodeURIComponent(category)}`
      );
      if (direct.videos?.length > 0) {
        return { videos: direct.videos, usedSource: 'YouTube Direct' };
      }
    } catch {
      // ignore
    }
    return { videos: [], usedSource: null };
  }

  async searchWithSort(query: string, sortBy: string, regionCode: string): Promise<VideoInfo[]> {
    if (this.regionalInstances.length > 0) {
      for (const inst of this.shuffled(this.regionalInstances)) {
        try {
          const list = await inst.searchSorted?.(query, sortBy, regionCode);
          if (list && list.length > 0) return list;
        } catch (err) {
          if (err instanceof DeadInstanceError) this.removeDeadInstance(inst);
        }
      }
    }
    const fallback = await this.search(query);
    if (sortBy === SORT_MODES.NEWEST) {
      return [...fallback].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
    }
    if (sortBy === SORT_MODES.MOST_VIEWED) {
      return [...fallback].sort((a, b) => b.views - a.views);
    }
    return fallback;
  }

  async fetchShortsCandidates(regionCode: string, page: number): Promise<ShortVideoItem[]> {
    const combined: ShortVideoItem[] = [];
    if (this.regionalInstances.length > 0) {
      for (const inst of this.shuffled(this.regionalInstances)) {
        try {
          const list = await inst.getShortsCandidates?.(regionCode, page);
          if (list && list.length > 0) {
            combined.push(...list);
            break;
          }
        } catch (err) {
          if (err instanceof DeadInstanceError) this.removeDeadInstance(inst);
        }
      }
    }

    if (combined.length === 0) {
      for (const inst of this.metadataInstances) {
        if (inst.kind === 'ytapilegacy' && inst.getShortsCandidates) {
          try {
            const list = await inst.getShortsCandidates(regionCode, page);
            if (list.length > 0) {
              combined.push(...list);
              break;
            }
          } catch {
            // continue
          }
        }
      }
    }

    if (combined.length === 0) {
      try {
        const direct = await fetchDirectYt<{ items: ShortVideoItem[] }>(`/api/yt/shorts?page=${Math.max(1, page)}`);
        if (direct.items?.length > 0) {
          combined.push(...direct.items);
        }
      } catch {
        // continue
      }
    }

    if (combined.length === 0) {
      const q = page > 1 ? '#youtubeshorts' : '#shorts';
      const fallback = await this.search(q);
      for (const v of fallback) {
        const dur = parseDurationSeconds(v.duration);
        if (dur <= 180) {
          combined.push({
            video: v,
            durationSeconds: dur > 0 ? dur : 30,
            verifiedShort: true,
            regionCode: 'GLOBAL',
            sourceBackend: 'Metadata'
          });
        }
      }
    }

    return deduplicateShorts(combined);
  }

  async testAllConfiguredInstances(configInput?: OrcaConfig): Promise<
    Array<{ kind: string; entry: string; ok: boolean; status: number; latencyMs: number; error?: string }>
  > {
    const cfg = configInput ?? orcaDb.getConfig();
    const items: Array<{ kind: string; url: string }> = [
      ...cfg.invidiousInstances.map((url) => ({ kind: 'invidious', url })),
      ...cfg.pipedInstances.map((url) => ({ kind: 'piped', url })),
      ...cfg.yt2009Instances.map((url) => ({ kind: 'yt2009', url })),
      ...cfg.typeTypeInstances.map((url) => ({ kind: 'typetype', url })),
      ...cfg.ytApiLegacyInstances.map((url) => ({ kind: 'ytapilegacy', url }))
    ];
    if (items.length === 0) return [];
    const res = await fetch('/api/instances/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items })
    });
    const data = (await res.json()) as {
      ok?: boolean;
      results?: Array<{ entry: string; ok: boolean; status: number; latencyMs: number; error?: string }>;
    };
    if (!res.ok || !data.results) return [];
    return data.results.map((r, idx) => ({ ...r, kind: items[idx]?.kind ?? 'unknown' }));
  }

  async updateInstancesFromRemote(url: string): Promise<{ version: number; count: number }> {
    const cfg = orcaDb.getConfig();
    const res = await fetch('/api/instances/remote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, currentVersion: cfg.instancesVersion })
    });
    const data = (await res.json()) as {
      error?: string;
      version?: number;
      invidious?: string[];
      yt2009?: string[];
      piped?: string[];
      typetype?: string[];
      ytapilegacy?: string[];
    };
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update instances');
    }
    const next: OrcaConfig = {
      ...cfg,
      invidiousInstances: data.invidious ?? [],
      yt2009Instances: data.yt2009 ?? [],
      pipedInstances: data.piped ?? [],
      typeTypeInstances: data.typetype ?? [],
      ytApiLegacyInstances: data.ytapilegacy ?? [],
      instancesVersion: data.version ?? cfg.instancesVersion,
      lastUpdate: Date.now()
    };
    orcaDb.saveConfig(next);
    this.reloadInstances(next);
    const total =
      next.invidiousInstances.length +
      next.yt2009Instances.length +
      next.pipedInstances.length +
      next.typeTypeInstances.length +
      next.ytApiLegacyInstances.length;
    return { version: next.instancesVersion, count: total };
  }
}

export const backendManager = new BackendManager();
