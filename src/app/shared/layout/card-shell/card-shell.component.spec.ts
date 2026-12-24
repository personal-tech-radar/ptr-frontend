import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CardShellComponent } from './card-shell.component';

@Component({
  standalone: true,
  imports: [CardShellComponent],
  template: '<app-card-shell [dimmed]="dim()"><aside>Notice</aside></app-card-shell>',
})
class CardShellHostComponent {
  readonly dim = signal(false);
}

describe('CardShellComponent', () => {
  it('renders and removes a non-blocking backdrop declaratively', async () => {
    const fixture = TestBed.configureTestingModule({
      imports: [CardShellHostComponent],
    }).createComponent(CardShellHostComponent);
    const element = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();
    expect(element.querySelector('.card-shell__backdrop')).toBeNull();

    fixture.componentInstance.dim.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const backdrop = element.querySelector('.card-shell__backdrop');
    expect(backdrop).not.toBeNull();
    if (!backdrop) throw new Error('Expected dimmed card backdrop');
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(backdrop).pointerEvents).toBe('none');

    fixture.componentInstance.dim.set(false);
    fixture.detectChanges();
    expect(element.querySelector('.card-shell__backdrop')).toBeNull();
    fixture.destroy();
  });
});
