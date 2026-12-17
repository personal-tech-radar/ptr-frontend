import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ANALYTICS_HOSTNAME, AnalyticsService, GTM_CONFIG } from './analytics.service';
import { ConsentService } from './consent.service';

describe('AnalyticsService', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    document.head.querySelector('#ptr-gtm-script')?.remove();
    delete window.dataLayer;
  });

  function createService(hostname: string, containerId = 'GTM-TEST'): AnalyticsService {
    TestBed.configureTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: GTM_CONFIG,
          useValue: {
            containerId,
            measurementId: 'G-TEST',
            productionHostnames: ['personalradar.dev'],
          },
        },
        { provide: ANALYTICS_HOSTNAME, useValue: hostname },
      ],
    });
    const consent = TestBed.inject(ConsentService);
    consent.initialize();
    consent.accept();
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

  it('cleans up loaded analytics when consent becomes unknown', async () => {
    const service = createService('personalradar.dev');
    service.start();
    expect(document.getElementById('ptr-gtm-script')).not.toBeNull();

    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(window.dataLayer).toEqual([]);
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(true);
    expect(document.getElementById('ptr-gtm-script')).toBeNull();
  });

  it('re-enables the GA flag when consent is accepted again', () => {
    const service = createService('personalradar.dev');
    (window as unknown as Record<string, unknown>)['ga-disable-G-TEST'] = true;
    service.start();

    expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(false);
  });

  it('does not revoke shared analytics state on non-production hosts', async () => {
    const service = createService('localhost');
    document.cookie = '_ga=unrelated; path=/';
    window.dataLayer = [{ event: 'gtm.js' }];
    sessionStorage.setItem('ptr.analytics.other-app', 'keep');
    service.start();

    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.cookie).toContain('_ga=unrelated');
    expect(window.dataLayer).toEqual([{ event: 'gtm.js' }]);
    expect(sessionStorage.getItem('ptr.analytics.other-app')).toBe('keep');
    expect(document.getElementById('ptr-gtm-script')).toBeNull();
  });

  it('preserves stored consent and deduplication during analytics bootstrap', async () => {
    localStorage.setItem(
      'ptr.analytics.consent',
      JSON.stringify({ version: 1, choice: 'accepted', expiresAt: Date.now() + 180 * 86400000 }),
    );
    document.cookie = '_ga=existing; path=/';
    sessionStorage.setItem('ptr.analytics.onboarding_start.user-1', '1');

    TestBed.configureTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: GTM_CONFIG,
          useValue: {
            containerId: 'GTM-TEST',
            measurementId: 'G-TEST',
            productionHostnames: ['personalradar.dev'],
          },
        },
        { provide: ANALYTICS_HOSTNAME, useValue: 'personalradar.dev' },
      ],
    });
    const service = TestBed.inject(AnalyticsService);
    const consent = TestBed.inject(ConsentService);
    consent.initialize();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(document.cookie).toContain('_ga=existing');
    expect(sessionStorage.getItem('ptr.analytics.onboarding_start.user-1')).toBe('1');
    expect(document.getElementById('ptr-gtm-script')).not.toBeNull();
    service.trackOnboardingStart('user-1');
    expect(window.dataLayer?.map((entry) => entry.event)).not.toContain('onboarding_start');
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
