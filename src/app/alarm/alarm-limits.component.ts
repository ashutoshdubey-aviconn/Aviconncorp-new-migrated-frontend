import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, AlarmLimitChange, AlarmLimitRow, AlarmLimits } from './alarm-api.service';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Alarm limits after going live (Super_Admin, 2026-12-02; rule changed 2026-12-03): an aisle's
 * normal use is its average of 7 days (site setting 5-7): the first days after a new baseline, or
 * the last days with data for an older one (again every week). High Consumption = normal + gap %
 * (site setting, default 50) of (baseline - normal), e.g. baseline 100, normal 30 -> 65; Bypassed
 * stays at the baseline. A limit can be typed per aisle (kept) or set back to automatic. The light
 * buffer is worked out from the same days unless typed. Backend: GET / POST alarmLimits/.
 */
@Component({
  selector: 'app-alarm-limits',
  templateUrl: './alarm-limits.component.html',
  styleUrls: ['./alarm.component.css', './sync-status.component.css', './aisle-lights.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatProgressSpinnerModule],
})
export class AlarmLimitsComponent implements OnInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  readonly closed = output<void>();

  readonly state = signal<LoadState>('loading');
  readonly error = signal<string | null>(null);
  readonly data = signal<AlarmLimits | null>(null);
  readonly busy = signal(false);
  readonly message = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  /** Form values (strings while typing). */
  readonly days = signal('');
  readonly percent = signal('');
  /** Typed High limit per aisle id, while editing. */
  readonly typed = signal<Record<number, string>>({});

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.api.alarmLimits(this.siteId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: d => this.show(d),
        error: (err: HttpErrorResponse) => { this.error.set(errorText(err)); this.state.set('error'); },
      });
  }

  private show(d: AlarmLimits): void {
    this.data.set(d);
    this.days.set(String(d.settings.limits_sample_days));
    this.percent.set(String(d.settings.high_consumption_gap_percent));
    this.typed.set({});
    this.state.set('ready');
  }

  private change(change: AlarmLimitChange): void {
    this.busy.set(true);
    this.saveError.set(null);
    this.message.set(null);
    this.api.changeAlarmLimits(this.siteId(), change)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: d => { this.show(d); this.message.set(d.msg ?? 'Saved.'); this.busy.set(false); },
        error: (err: HttpErrorResponse) => { this.saveError.set(errorText(err)); this.busy.set(false); },
      });
  }

  settingsChanged(): boolean {
    const s = this.data()?.settings;
    return !!s && (Number(this.days()) !== s.limits_sample_days || Number(this.percent()) !== s.high_consumption_gap_percent);
  }

  saveSettings(): void {
    this.change({ settings: {
      limits_sample_days: Number(this.days()), high_consumption_gap_percent: Number(this.percent()) } });
  }

  setTyped(row: AlarmLimitRow, value: string): void {
    this.typed.set({ ...this.typed(), [row.aisle_id]: value });
  }

  typedValue(row: AlarmLimitRow): string {
    return this.typed()[row.aisle_id] ?? (row.high_consumption_units === null ? '' : String(row.high_consumption_units));
  }

  /** The cell holds a valid number different from the stored limit. */
  canSaveLimit(row: AlarmLimitRow): boolean {
    const raw = this.typed()[row.aisle_id];
    if (raw === undefined || raw.trim() === '') return false;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 && n !== row.high_consumption_units;
  }

  saveLimit(row: AlarmLimitRow): void {
    this.change({ aisle_id: row.aisle_id, high_consumption_units: Number(this.typed()[row.aisle_id]) });
  }

  backToAuto(row: AlarmLimitRow): void {
    this.change({ aisle_id: row.aisle_id, auto: true });
  }

  bufferAuto(): void {
    this.change({ light_buffer_auto: true });
  }

  recalculate(): void {
    this.change({ recalculate: true });
  }
}

function errorText(err: HttpErrorResponse): string {
  if (err.status === 403) return 'Only Super Admin users can see or change the alarm limits.';
  return err.error?.msg || err.error?.detail || err.message || 'Request failed.';
}
