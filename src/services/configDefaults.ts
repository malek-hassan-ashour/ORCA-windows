import type { OrcaConfig, RegionalPreferences } from '../types/orca';

export const DEFAULT_INSTANCES_UPDATE_URL =
  'https://raw.githubusercontent.com/malek-hassan-ashour/ORCA/main/instances.json';

export const DEFAULT_DOWNLOAD_FOLDER = 'Downloads/ORCA';

export const DEFAULT_INSTANCES_SNAPSHOT = {
  version: 2,
  invidious: ['https://yt.chocolatemoo53.com', 'https://inv.nadeko.net'] as string[],
  yt2009: [] as string[],
  piped: ['https://api.piped.private.coffee,https://proxy.piped.private.coffee'] as string[],
  typetype: [] as string[],
  ytapilegacy: [] as string[]
};

export function createDefaultConfig(): OrcaConfig {
  return {
    invidiousInstances: [...DEFAULT_INSTANCES_SNAPSHOT.invidious],
    yt2009Instances: [...DEFAULT_INSTANCES_SNAPSHOT.yt2009],
    pipedInstances: [...DEFAULT_INSTANCES_SNAPSHOT.piped],
    typeTypeInstances: [...DEFAULT_INSTANCES_SNAPSHOT.typetype],
    ytApiLegacyInstances: [...DEFAULT_INSTANCES_SNAPSHOT.ytapilegacy],
    preferredQuality: '360',
    updateInstancesFromUrl: false,
    instancesUpdateUrl: DEFAULT_INSTANCES_UPDATE_URL,
    updateFrequency: 1,
    lastUpdate: 0,
    instancesVersion: DEFAULT_INSTANCES_SNAPSHOT.version,
    useExternalPlayer: false,
    streamPlayback: true,
    convertVideos: false,
    convertCodec: 'mpeg4',
    asyncSetVideoUri: false,
    fullscreenRotateLandscape: true,
    hideShortsRecommendations: true,
    hideShortsSubscriptions: true,
    shortLengthSeconds: 90,
    autoClearCache: false,
    lastCacheClear: 0,
    downloadFolder: DEFAULT_DOWNLOAD_FOLDER,
    language: 'system',
    shortsEnabled: true,
    shortsAutoplay: true,
    shortsPreloadNext: true,
    shortsDataSaver: false
  };
}

export function createDefaultRegionalPrefs(): RegionalPreferences {
  return {
    userCountry: 'US',
    countryName: 'United States',
    detectionSource: 'default',
    autoDetect: true,
    regionalEnabled: true,
    globalEnabled: true,
    lastUpdated: 0
  };
}
