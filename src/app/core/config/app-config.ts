export interface GtmConfig {
  readonly containerId: string;
  readonly measurementId: string;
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
      measurementId: 'G-WTMTZPJYTQ',
      productionHostnames: ['personalradar.dev', 'www.personalradar.dev'],
    } satisfies GtmConfig,
    cookiePolicyId: 'ea7c439b-ae6d-4ed6-8c31-e932eb724e49',
  },
} as const;
