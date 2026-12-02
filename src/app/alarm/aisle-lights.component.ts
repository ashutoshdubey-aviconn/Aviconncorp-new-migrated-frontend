import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AisleLights, AisleLightsRow, AlarmApiService, LightGroup } from './alarm-api.service';

type LoadState = 'loading' | 'ready' | 'error';

/** Quick-pick sizes for a new light group; any watt can be typed. */
export const COMMON_WATTS = [18, 20, 24, 36, 40, 60, 100, 150, 200];

/**
 * Lights & Max Units (Super_Admin, 2026-12-02): the light groups of every aisle of a site
 * (count x watt, any mix, e.g. 40 x 20 W + 10 x 200 W highbay) and the units they allow:
 *   connected kW x hours (EL 24 h, NL the site's NL hours) = expected units per day,
 *   + the buffer % for other loads = max units per day. A day above it raises the
 *   Above Max Possible Consumption alarm; the reading is kept as reported.
 * Backend: GET / POST aisleLights/.
 */
@Component({
  selector: 'app-aisle-lights',
  templateUrl: './aisle-lights.component.html',
  styleUrls: ['./alarm.component.css', './sync-status.component.css', './aisle-lights.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FormsModule, MatProgressSpinnerModule],
})
export class AisleLightsComponent implements OnInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  readonly closed = output<void>();
  /** Emitted after the lights or the buffer were saved (the Automatic baseline updates its table). */
  readonly saved = output<AisleLights>();

  readonly commonWatts = COMMON_WATTS;
  readonly state = signal<LoadState>('loading');
  readonly error = signal<string | null>(null);
  readonly data = signal<AisleLights | null>(null);
  /** Aisle being edited and its draft groups. */
  readonly editing = signal<number | null>(null);
  readonly draft = signal<LightGroup[]>([]);
  readonly saving = signal(false);
  readonly message = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly buffer = signal<number | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.api.aisleLights(this.siteId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: d => this.show(d),
        error: (err: HttpErrorResponse) => { this.error.set(errorText(err)); this.state.set('error'); },
      });
  }

  private show(d: AisleLights): void {
    this.data.set(d);
    this.buffer.set(d.buffer_percent);
    this.state.set('ready');
  }

  summary(row: AisleLightsRow): string {
    return row.groups.map(g => `${g.count} × ${g.watt} W${g.label ? ' ' + g.label : ''}`).join(', ');
  }

  edit(row: AisleLightsRow): void {
    this.editing.set(row.aisle_id);
    this.draft.set(row.groups.length ? row.groups.map(g => ({ ...g })) : [{ label: '', watt: 20, count: 1 }]);
    this.saveError.set(null);
    this.message.set(null);
  }

  cancel(): void {
    this.editing.set(null);
    this.saveError.set(null);
  }

  addGroup(): void {
    this.draft.update(groups => [...groups, { label: '', watt: 20, count: 1 }]);
  }

  removeGroup(index: number): void {
    this.draft.update(groups => groups.filter((_, i) => i !== index));
  }

  setGroup(index: number, field: keyof LightGroup, value: string | number): void {
    this.draft.update(groups => groups.map((g, i) =>
      i !== index ? g : { ...g, [field]: field === 'label' ? String(value) : Number(value) }));
  }

  /** Connected kW of the draft, shown while editing. */
  draftKw(): number {
    return this.draft().reduce((sum, g) => sum + (Number(g.watt) || 0) * (Number(g.count) || 0), 0) / 1000;
  }

  save(row: AisleLightsRow): void {
    this.saving.set(true);
    this.saveError.set(null);
    this.api.saveAisleLights(this.siteId(), row.aisle_id, this.draft())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: d => {
          this.show(d); this.editing.set(null); this.message.set(d.msg ?? 'Saved.'); this.saving.set(false);
          this.saved.emit(d);
        },
        error: (err: HttpErrorResponse) => { this.saveError.set(errorText(err)); this.saving.set(false); },
      });
  }

  saveBuffer(): void {
    const value = Number(this.buffer());
    this.saving.set(true);
    this.saveError.set(null);
    this.api.saveLightBuffer(this.siteId(), value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: d => { this.show(d); this.message.set(d.msg ?? 'Saved.'); this.saving.set(false); this.saved.emit(d); },
        error: (err: HttpErrorResponse) => { this.saveError.set(errorText(err)); this.saving.set(false); },
      });
  }
}

function errorText(err: HttpErrorResponse): string {
  if (err.status === 403) return 'Only Super Admin users can see or change the lights.';
  return err.error?.msg || err.error?.detail || err.message || 'Request failed.';
}
