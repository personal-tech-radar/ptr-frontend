import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { EmailActionNoticeService } from './email-action-notice.service';

describe('EmailActionNoticeService', () => {
  it('captures each supported action', () => {
    const service = TestBed.configureTestingModule({
      providers: [EmailActionNoticeService],
    }).inject(EmailActionNoticeService);
    expect(service.capture('save')).toBe(true);
    expect(service.action()).toBe('save');
    expect(service.capture('useful')).toBe(true);
    expect(service.capture('not_useful')).toBe(true);
    expect(service.capture('error')).toBe(true);
  });

  it('rejects unsupported actions', () => {
    const service = TestBed.configureTestingModule({
      providers: [EmailActionNoticeService],
    }).inject(EmailActionNoticeService);
    expect(service.capture('unsupported')).toBe(false);
    expect(service.capture(null)).toBe(false);
  });

  it('dismisses a captured notice', () => {
    const service = TestBed.configureTestingModule({
      providers: [EmailActionNoticeService],
    }).inject(EmailActionNoticeService);
    service.capture('error');
    service.dismiss();
    expect(service.action()).toBeNull();
  });
});
