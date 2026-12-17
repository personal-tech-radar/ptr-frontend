import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { effect, inject, Injectable, InjectionToken, PLATFORM_ID } from '@angular/core';

import { APP_CONFIG, GtmConfig } from '../config/app-config';
import { ConsentService } from './consent.service';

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
  private readonly consent = inject(ConsentService);
  private enabled = false;
  private initialized = false;
  private revoked = false;
  private readonly memoryEvents = new Set<string>();

  constructor() {
    effect(() => {
      const status = this.consent.status();
      if (!this.consent.resolved()) return;
      if (status === 'accepted') {
        this.revoked = false;
        this.start();
      } else this.revoke();
    });
  }

  start(): void {
    if (
      !this.browser ||
      this.consent.status() !== 'accepted' ||
      this.revoked ||
      !this.isProductionHost() ||
      !this.isSafeTrackingPath() ||
      !this.config.containerId
    )
      return;
    this.enabled = true;
    const win = this.document.defaultView;
    if (!win) return;
    (win as unknown as Record<string, unknown>)[`ga-disable-${this.config.measurementId}`] = false;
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
    if (
      !this.enabled ||
      this.consent.status() !== 'accepted' ||
      !userId ||
      !this.browser ||
      !this.isSafeTrackingLocation()
    )
      return;
    const storageKey = `${SESSION_KEY_PREFIX}.${event}.${userId}`;
    try {
      const storage = this.document.defaultView?.sessionStorage;
      if (storage?.getItem(storageKey)) return;
      storage?.setItem(storageKey, '1');
    } catch {
      if (this.memoryEvents.has(storageKey)) return;
      this.memoryEvents.add(storageKey);
    }
    this.document.defaultView?.dataLayer?.push({ event, ...this.safePageContext() });
  }

  private revoke(): void {
    if (
      !this.browser ||
      !this.isProductionHost() ||
      !this.config.containerId ||
      !this.config.measurementId
    )
      return;
    this.revoked = true;
    this.enabled = false;
    const win = this.document.defaultView;
    if (win && this.config.containerId) {
      (win as unknown as Record<string, unknown>)[`ga-disable-${this.config.measurementId}`] = true;
    }
    this.deleteAnalyticsCookies();
    try {
      for (let index = win?.sessionStorage.length ?? 0; index > 0; index -= 1) {
        const key = win?.sessionStorage.key(index - 1);
        if (key && /^ptr\.analytics\.(sign_up|onboarding_start|onboarding_complete)\./.test(key)) {
          win?.sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Storage may be blocked; the in-memory revoke still prevents new events.
    }
    this.document.getElementById('ptr-gtm-script')?.remove();
    if (win?.dataLayer) win.dataLayer.length = 0;
    if (win && this.initialized) {
      this.initialized = false;
      win.setTimeout(() => win.location.reload(), 0);
    }
  }

  private deleteAnalyticsCookies(): void {
    const hostname = this.hostname.replace(/^www\./, '');
    const cookieNames = (this.document.cookie.match(/(?:^|;\s*)([^=]+)/g) ?? [])
      .map((cookie) => cookie.replace(/^;\s*|^\s*/, ''))
      .filter((name) =>
        /^(?:_ga(?:_|$)|_gid(?:_|$)|_gat(?:_|$)|_gac(?:_|$)|_gcl(?:_|$))/.test(name),
      );
    for (const name of cookieNames) {
      for (const path of ['/', this.document.defaultView?.location.pathname ?? '/']) {
        for (const domain of ['', hostname, `.${hostname}`, `www.${hostname}`]) {
          this.document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}${domain ? `; domain=${domain}` : ''}`;
        }
      }
    }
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
