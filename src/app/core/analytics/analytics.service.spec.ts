import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ANALYTICS_HOSTNAME, AnalyticsService, GTM_CONFIG } from './analytics.service';

describe('AnalyticsService', () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.head.querySelector('#ptr-gtm-script')?.remove();
    delete window.dataLayer;
  });

  function createService(hostname: string, containerId = 'GTM-TEST'): AnalyticsService {
    TestBed.configureTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: GTM_CONFIG,
          useValue: { containerId, productionHostnames: ['personalradar.dev'] },
        },
        { provide: ANALYTICS_HOSTNAME, useValue: hostname },
      ],
    });
    return TestBed.inject(AnalyticsService);
  }

  it('loads only with a configured production container and emits the three events', () => {
    const service = createService('personalradar.dev');
    service.start();
    service.trackSignUp('user-1');
    service.trackOnboardingStart('user-1');
    service.trackOnboardingComplete('user-1');

    expect(document.getElementById('ptr-gtm-script')).not.toBeNull();
    expect(window.dataLayer?.map((entry) => entry.event)).toEqual([
      undefined,
      'gtm.js',
      'sign_up',
      'onboarding_start',
      'onboarding_complete',
    ]);
    for (const entry of window.dataLayer ?? []) {
      if (!entry.page_location) continue;
      expect(entry.page_location).not.toMatch(/[?#]/);
      expect(entry.page_referrer).not.toMatch(/[?#]/);
      expect(entry.page_path).not.toMatch(/[?#]/);
    }
  });

  it('deduplicates repeated events in one user tab session', () => {
    const service = createService('personalradar.dev');
    service.start();
    service.trackOnboardingStart('user-1');
    service.trackOnboardingStart('user-1');
    service.trackOnboardingComplete('user-1');
    service.trackOnboardingComplete('user-1');

    expect(window.dataLayer?.map((entry) => entry.event)).toEqual([
      undefined,
      'gtm.js',
      'onboarding_start',
      'onboarding_complete',
    ]);
  });

  it('does not load or push events on local hosts or without a container ID', () => {
    const local = createService('localhost');
    local.start();
    local.trackSignUp('user-1');
    expect(document.getElementById('ptr-gtm-script')).toBeNull();
    expect(window.dataLayer).toBeUndefined();

    TestBed.resetTestingModule();
    const disabled = createService('personalradar.dev', '');
    disabled.start();
    disabled.trackSignUp('user-1');
    expect(document.getElementById('ptr-gtm-script')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it('does not load on token-bearing action routes', () => {
    const service = createService('personalradar.dev');
    window.history.replaceState({}, '', '/auth/verify-email?token=secret');
    service.start();
    service.trackSignUp('user-1');

    expect(document.getElementById('ptr-gtm-script')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    window.history.replaceState({}, '', '/');
  });

  it('does not push business events after navigating to a token-bearing action route', () => {
    const service = createService('personalradar.dev');
    service.start();
    window.history.replaceState({}, '', '/auth/password/reset/token-value');
    service.trackSignUp('user-1');

    expect(window.dataLayer?.map((entry) => entry.event)).toEqual([undefined, 'gtm.js']);
    window.history.replaceState({}, '', '/');
  });

  it('starts lazily after a sensitive landing and queues context before one onboarding event', () => {
    const service = createService('personalradar.dev');
    window.history.replaceState({}, '', '/auth/verify-email?token=secret');
    service.start();
    service.trackOnboardingStart('user-1');

    window.history.replaceState({}, '', '/onboarding');
    service.trackOnboardingStart('user-1');
    service.trackOnboardingStart('user-1');

    expect(window.dataLayer?.map((entry) => entry.event)).toEqual([
      undefined,
      'gtm.js',
      'onboarding_start',
    ]);
    expect(window.dataLayer?.[0].page_location).toMatch(/\/onboarding$/);
    expect(window.dataLayer?.[0].page_referrer).toBe('');
    expect(document.getElementById('ptr-gtm-script')).not.toBeNull();
    window.history.replaceState({}, '', '/');
  });
});
