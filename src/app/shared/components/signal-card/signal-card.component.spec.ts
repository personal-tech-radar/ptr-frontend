import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { SignalItem } from '../../../core/models/api.models';
import { SignalCardComponent } from './signal-card.component';

const signal: SignalItem = {
  articleId: 'signal-1',
  title: 'Signal title',
  url: 'https://example.com',
  sourceName: 'Source',
  publishedAt: '2026-08-14T12:00:00Z',
  shortSummary: 'Summary',
  saved: false,
};

describe('SignalCardComponent', () => {
  it('announces a successful save and keeps the saved pressed state', async () => {
    await TestBed.configureTestingModule({
      imports: [SignalCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalCardComponent);
    fixture.componentRef.setInput('signal', { ...signal, saved: true });
    fixture.componentRef.setInput('actions', true);
    fixture.componentRef.setInput('saveConfirmed', true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const buttons = element.querySelectorAll<HTMLButtonElement>('button');
    const saveButton = buttons.item(buttons.length - 1);
    expect(saveButton.textContent).toContain('Saved successfully');
    expect(saveButton.getAttribute('aria-pressed')).toBe('true');
    expect(saveButton.getAttribute('aria-live')).toBe('polite');
  });

  it('renders the saved-only action as a filled remove button', async () => {
    await TestBed.configureTestingModule({
      imports: [SignalCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalCardComponent);
    fixture.componentRef.setInput('signal', signal);
    fixture.componentRef.setInput('actions', true);
    fixture.componentRef.setInput('savedOnly', true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const saveButton = element.querySelectorAll<HTMLButtonElement>('button').item(2);
    expect(saveButton.textContent?.trim()).toContain('[×] Remove from saved');
    expect(saveButton.classList.contains('saved-action')).toBe(true);
    expect(saveButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('renders the Protect summary, evidence, and actions without Why it matters', async () => {
    await TestBed.configureTestingModule({
      imports: [SignalCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalCardComponent);
    fixture.componentRef.setInput('signal', {
      ...signal,
      direction: 'protect',
      affectedTechnology: 'Angular',
      protectContent: {
        summary: 'The existing summary already explains the change.',
        evidence: ['A concrete source-backed finding.'],
        actions: ['Review the upgrade path.'],
      },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.source')?.textContent).toContain('Source: Source');
    expect(element.querySelector('.technology')?.textContent).toContain('Technology: Angular');
    expect(element.querySelector('.content p')?.textContent).toContain(
      'The existing summary already explains the change.',
    );
    expect(element.querySelector('.protect-details')?.textContent).toContain(
      'A concrete source-backed finding.',
    );
    expect(element.querySelector('.why-it-matters')).toBeNull();
  });

  it('labels Discover source metadata and omits Technology metadata', async () => {
    await TestBed.configureTestingModule({
      imports: [SignalCardComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(SignalCardComponent);
    fixture.componentRef.setInput('signal', {
      ...signal,
      direction: 'discover',
      affectedTechnology: 'Angular',
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.source')?.textContent?.trim()).toBe('Source: Source');
    expect(element.querySelector('.technology')).toBeNull();
  });
});
