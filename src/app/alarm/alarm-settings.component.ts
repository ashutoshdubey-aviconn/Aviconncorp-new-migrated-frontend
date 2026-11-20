import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, AlarmSettingMode, AlarmSettingRow, AlarmSettings } from './alarm-api.service';

type LoadState = 'loading' | 'ready' | 'error';

export const MODE_LABELS: Record<AlarmSettingMode, string> = {
  default: 'Default', auto: 'Auto', manual: 'Manual', off: 'Off',
};
const GROUP_ORDER = ['Consumption', 'Gateway', 'Power'];

/** One row being edited; `saved` is what the server has. */
interface Draft extends AlarmSettingRow {
  saved: AlarmSettingRow;
  busy: boolean;
  message: string | null;
  error: boolean;
}

/**
 * Alarm settings of a site (Super_Admin): per alarm type Default / Auto / Manual (with a
 * threshold) / Off, and which e-mail groups get it. Backend: GET / POST alarmSettings/,
 * the same rows as Django admin's AlarmSetting; a change applies within one alarm check.
 */
@Component({
  selector: 'app-alarm-settings',
  templateUrl: './alarm-settings.component.html',
  styleUrls: ['./alarm.component.css', './alarm-settings.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatProgressSpinnerModule],
})
export class AlarmSettingsComponent implements OnInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  readonly closed = output<void>();

  readonly modes: AlarmSettingMode[] = ['default', 'auto', 'manual', 'off'];
  readonly modeLabels = MODE_LABELS;
  readonly state = signal<LoadState>('loading');
  readonly error = signal<string | null>(null);
  readonly rows = signal<Draft[]>([]);
  /** Rows grouped Consumption / Gateway / Power, in that order. */
  readonly groups = computed(() => GROUP_ORDER
    .map(name => ({ name, rows: this.rows().filter(r => r.group === name) }))
    .filter(g => g.rows.length));
  readonly changedCount = computed(() => this.rows().filter(r => r.mode !== 'default').length);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.api.alarmSettings(this.siteId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: settings => {
          this.rows.set(settings.data.map(row => this.draft(row)));
          this.state.set('ready');
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(errorText(err));
          this.state.set('error');
        },
      });
  }

  /** Change one field of a row (not saved yet). */
  edit(type: number, change: Partial<AlarmSettingRow>): void {
    this.rows.update(rows => rows.map(r => r.alarm_type === type ? { ...r, ...change, message: null, error: false } : r));
  }

  setThreshold(type: number, value: string): void {
    this.edit(type, { threshold: value === '' ? null : Number(value) });
  }

  dirty(r: Draft): boolean {
    const s = r.saved;
    return r.mode !== s.mode || r.email_software !== s.email_software || r.email_ground !== s.email_ground
      || (r.mode === 'manual' && r.threshold !== s.threshold);
  }

  /** Why a row can't be saved yet, or null. */
  invalid(r: Draft): string | null {
    if (r.mode === 'manual' && !r.unit) return 'This alarm has no manual threshold: use Auto or Off.';
    if (r.mode === 'manual' && !(r.threshold !== null && r.threshold > 0)) return `Enter a threshold above 0 (${r.unit}).`;
    return null;
  }

  save(r: Draft): void {
    if (this.invalid(r) || r.busy) return;
    this.patch(r.alarm_type, { busy: true, message: null, error: false });
    this.api.saveAlarmSetting(this.siteId(), {
      alarm_type: r.alarm_type,
      mode: r.mode,
      threshold: r.mode === 'manual' ? r.threshold : null,
      email_software: r.email_software,
      email_ground: r.email_ground,
      repeat_tolerance_percent: r.repeat_tolerance_percent,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings: AlarmSettings) => {
          const fresh = settings.data.find(x => x.alarm_type === r.alarm_type);
          if (fresh) {
            this.rows.update(rows => rows.map(x => x.alarm_type === r.alarm_type
              ? { ...this.draft(fresh), message: 'Saved.' } : x));
          }
        },
        error: (err: HttpErrorResponse) => this.patch(r.alarm_type, { busy: false, message: errorText(err), error: true }),
      });
  }

  /** Put the row back to what the server has. */
  reset(r: Draft): void {
    this.rows.update(rows => rows.map(x => x.alarm_type === r.alarm_type ? this.draft(r.saved) : x));
  }

  private patch(type: number, change: Partial<Draft>): void {
    this.rows.update(rows => rows.map(r => r.alarm_type === type ? { ...r, ...change } : r));
  }

  private draft(row: AlarmSettingRow): Draft {
    return { ...row, saved: row, busy: false, message: null, error: false };
  }
}

function errorText(err: HttpErrorResponse): string {
  if (err.status === 403) return 'Only Super Admin users can change alarm settings.';
  return err.error?.msg || err.error?.detail || err.message || 'Request failed.';
}
