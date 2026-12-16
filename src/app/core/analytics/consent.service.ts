import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type ConsentChoice = 'accepted' | 'declined';
export type ConsentStatus = ConsentChoice | 'unknown';

interface StoredConsent {
  readonly version: 1;
  readonly choice: ConsentChoice;
  readonly expiresAt: number;
}

const STORAGE_KEY = 'ptr.analytics.consent';
const CONSENT_VERSION = 1;
const CONSENT_TTL_MS = 180 * 24 * 60 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly statusSignal = signal<ConsentStatus>('unknown');
  private readonly resolvedSignal = signal(false);
  private readonly settingsOpenSignal = signal(false);
  private initialized = false;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;

  readonly status = this.statusSignal.asReadonly();
  readonly resolved = this.resolvedSignal.asReadonly();
  readonly settingsOpen = this.settingsOpenSignal.asReadonly();

  initialize(): void {
    if (!this.browser || this.initialized) return;
    this.initialized = true;
    this.readStoredChoice();
    this.resolvedSignal.set(true);
    this.document.defaultView?.addEventListener('storage', this.onStorage);
  }

  accept(): void {
    this.saveChoice('accepted');
    this.settingsOpenSignal.set(false);
  }

  decline(): void {
    this.saveChoice('declined');
    this.settingsOpenSignal.set(false);
  }

  openSettings(): void {
    this.settingsOpenSignal.set(true);
  }

  private readonly onStorage = (event: StorageEvent): void => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    this.readStoredChoice();
  };

  private readStoredChoice(): void {
    const storage = this.getStorage();
    if (!storage) {
      this.statusSignal.set('unknown');
      return;
    }
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        this.statusSignal.set('unknown');
        return;
      }
      const value: unknown = JSON.parse(raw);
      if (!this.isStoredConsent(value) || value.expiresAt <= Date.now()) {
        storage.removeItem(STORAGE_KEY);
        this.statusSignal.set('unknown');
        return;
      }
      this.statusSignal.set(value.choice);
      this.scheduleExpiry(value.expiresAt);
    } catch {
      this.statusSignal.set('unknown');
    }
  }

  private saveChoice(choice: ConsentChoice): void {
    this.statusSignal.set(choice);
    this.scheduleExpiry(Date.now() + CONSENT_TTL_MS);
    if (!this.browser) return;
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: CONSENT_VERSION,
          choice,
          expiresAt: Date.now() + CONSENT_TTL_MS,
        }),
      );
    } catch {
      // A blocked store must not prevent the user from making a current-page choice.
    }
  }

  private scheduleExpiry(expiresAt: number): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    const remaining = Math.max(0, expiresAt - Date.now());
    this.expiryTimer = setTimeout(
      () => {
        this.expiryTimer = undefined;
        if (Date.now() < expiresAt) this.scheduleExpiry(expiresAt);
        else this.readStoredChoice();
      },
      Math.min(remaining, 2_147_000_000),
    );
    const timer = this.expiryTimer as ReturnType<typeof setTimeout> & { unref?: () => void };
    timer.unref?.();
  }

  private getStorage(): Storage | null {
    try {
      return this.document.defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private isStoredConsent(value: unknown): value is StoredConsent {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Record<string, unknown>;
    return (
      candidate['version'] === CONSENT_VERSION &&
      (candidate['choice'] === 'accepted' || candidate['choice'] === 'declined') &&
      typeof candidate['expiresAt'] === 'number' &&
      Number.isFinite(candidate['expiresAt'])
    );
  }
}
