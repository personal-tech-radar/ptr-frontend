export interface GtmConfig {
  readonly containerId: string;
  readonly productionHostnames: readonly string[];
}

export const APP_CONFIG = {
  apiUrl: '/api/backend',
  publicApiUrl: '/api/public',
  siteUrl: 'https://personalradar.dev',
  analytics: {
    gtm: {
      // The production container ID is supplied separately; an empty ID keeps tracking disabled.
      containerId: 'GTM-TV7823FM',
      productionHostnames: ['personalradar.dev', 'www.personalradar.dev'],
    } satisfies GtmConfig,
  },
} as const;
