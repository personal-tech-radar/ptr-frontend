import { Injectable, signal } from '@angular/core';

export type EmailAction = 'save' | 'useful' | 'not_useful' | 'error';

const EMAIL_ACTIONS = new Set<EmailAction>(['save', 'useful', 'not_useful', 'error']);

export function isEmailAction(value: string | null): value is EmailAction {
  return !!value && EMAIL_ACTIONS.has(value as EmailAction);
}

@Injectable({ providedIn: 'root' })
export class EmailActionNoticeService {
  private readonly currentAction = signal<EmailAction | null>(null);
  readonly action = this.currentAction.asReadonly();

  capture(value: string | null): boolean {
    if (!isEmailAction(value)) return false;
    this.currentAction.set(value);
    return true;
  }

  dismiss(): void {
    this.currentAction.set(null);
  }
}
