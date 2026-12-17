import { TestBed } from '@angular/core/testing';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

import { ConsentService } from './consent.service';

describe('ConsentService', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  afterEach(() => vi.useRealTimers());

  function createService(): ConsentService {
    const service = TestBed.inject(ConsentService);
    service.initialize();
    return service;
  }

  it('treats malformed stored consent as unknown', () => {
    localStorage.setItem('ptr.analytics.consent', '{bad json');

    expect(createService().status()).toBe('unknown');
  });

  it('updates the decision when another tab changes or clears storage', () => {
    const service = createService();
    service.accept();
    localStorage.setItem(
      'ptr.analytics.consent',
      JSON.stringify({ version: 1, choice: 'declined', expiresAt: Date.now() + 1000 }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: 'ptr.analytics.consent' }));
    expect(service.status()).toBe('declined');

    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(service.status()).toBe('unknown');
  });

  it('expires an accepted decision without polling', () => {
    vi.useFakeTimers();
    localStorage.setItem(
      'ptr.analytics.consent',
      JSON.stringify({ version: 1, choice: 'accepted', expiresAt: Date.now() + 1000 }),
    );
    const service = createService();

    vi.advanceTimersByTime(1001);

    expect(service.status()).toBe('unknown');
    expect(localStorage.getItem('ptr.analytics.consent')).toBeNull();
  });
});
