import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, PLATFORM_ID } from '@angular/core';

import { APP_CONFIG, GtmConfig } from '../config/app-config';

export const GTM_CONFIG = new InjectionToken<GtmConfig>('GTM_CONFIG', {
  providedIn: 'root',
  factory: () => APP_CONFIG.analytics.gtm,
});
export const ANALYTICS_HOSTNAME = new InjectionToken<string>('ANALYTICS_HOSTNAME', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).location.hostname,
});

type FunnelEvent = 'sign_up' | 'onboarding_start' | 'onboarding_complete';
interface DataLayerEntry {
  event?: FunnelEvent | 'gtm.js';
  'gtm.start'?: number;
  page_location?: string;
  page_referrer?: string;
  page_path?: string;
  page_title?: string;
}

declare global {
  interface Window {
    dataLayer?: DataLayerEntry[];
  }
}

const SESSION_KEY_PREFIX = 'ptr.analytics';

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly config = inject(GTM_CONFIG);
  private readonly hostname = inject(ANALYTICS_HOSTNAME);
  private enabled = false;
  private initialized = false;
  private readonly memoryEvents = new Set<string>();

  start(): void {
    if (
      !this.browser ||
      !this.isProductionHost() ||
      !this.isSafeTrackingPath() ||
      !this.config.containerId
    )
      return;
    this.enabled = true;
    const win = this.document.defaultView;
    if (!win) return;
    win.dataLayer ??= [];
    if (!this.initialized) {
      win.dataLayer.push(this.safePageContext());
      win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      this.initialized = true;
    }
    if (this.document.getElementById('ptr-gtm-script')) return;

    const script = this.document.createElement('script');
    script.id = 'ptr-gtm-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(this.config.containerId)}`;
    this.document.head.appendChild(script);
  }

  trackSignUp(userId: string): void {
    this.trackOnce('sign_up', userId);
  }
  trackOnboardingStart(userId: string): void {
    this.trackOnce('onboarding_start', userId);
  }
  trackOnboardingComplete(userId: string): void {
    this.trackOnce('onboarding_complete', userId);
  }

  private trackOnce(event: FunnelEvent, userId: string): void {
    if (!this.enabled) this.start();
    if (!this.enabled || !userId || !this.browser || !this.isSafeTrackingLocation()) return;
    const storageKey = `${SESSION_KEY_PREFIX}.${event}.${userId}`;
    try {
      if (sessionStorage.getItem(storageKey)) return;
      sessionStorage.setItem(storageKey, '1');
    } catch {
      if (this.memoryEvents.has(storageKey)) return;
      this.memoryEvents.add(storageKey);
    }
    this.document.defaultView?.dataLayer?.push({ event, ...this.safePageContext() });
  }

  private isProductionHost(): boolean {
    return this.config.productionHostnames.includes(this.hostname);
  }

  private isSafeTrackingPath(): boolean {
    return this.isSafeTrackingLocation();
  }

  private isSafeTrackingLocation(
    path = this.document.defaultView?.location.pathname ?? '/',
    search = this.document.defaultView?.location.search ?? '',
  ): boolean {
    const protectedPaths = [
      '/verify-email',
      '/auth/verify-email',
      '/reset-password',
      '/auth/password/reset',
    ];
    if (
      protectedPaths.some(
        (protectedPath) => path === protectedPath || path.startsWith(`${protectedPath}/`),
      )
    ) {
      return false;
    }
    return ![...new URLSearchParams(search).keys()].some((key) =>
      ['token', 'access_token', 'refresh_token', 'refreshtoken', 'code', 'state'].includes(
        key.toLowerCase(),
      ),
    );
  }

  private safePageContext(): Omit<DataLayerEntry, 'event'> {
    const location = this.document.defaultView?.location;
    const path = location?.pathname ?? '/';
    return {
      page_location: `${location?.origin ?? ''}${path}`,
      page_referrer: this.safeReferrer(location?.origin ?? ''),
      page_path: path,
      page_title: this.document.title,
    };
  }

  private safeReferrer(origin: string): string {
    const referrer = this.document.referrer;
    if (!referrer) return '';
    try {
      const url = new URL(referrer, origin || undefined);
      return (url.protocol === 'http:' || url.protocol === 'https:') &&
        this.isSafeTrackingLocation(url.pathname, url.search)
        ? `${url.origin}${url.pathname}`
        : '';
    } catch {
      return '';
    }
  }
}
