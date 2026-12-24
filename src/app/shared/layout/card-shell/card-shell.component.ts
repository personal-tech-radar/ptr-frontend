import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-card-shell',
  templateUrl: './card-shell.component.html',
  styleUrl: './card-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardShellComponent {
  readonly dimmed = input(false);
}
