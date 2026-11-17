import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, AppliedSpread, CatchUpPreview, CatchUpSpreadResult, toApiDate } from './alarm-api.service';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Catch-up spread (Super_Admin): when a gateway stores nothing for a while,
 * its first hour back carries the whole gap's energy (a Consumption Spike
 * "catch-up"). This panel previews those hours for a site and day, spreads the
 * ticked ones evenly over the missing hours (backend: POST catchUpSpread/,
 * docs/consumption/CATCH_UP_SPREAD.md in the backend repo) and can undo a spread.
 * Confirmations are inline (no browser dialogs).
 */
@Component({
  selector: 'app-catch-up-spread',
  templateUrl: './catch-up-spread.component.html',
  styleUrls: ['./alarm.component.css', './catch-up-spread.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatProgressSpinnerModule],
})
export class CatchUpSpreadComponent implements OnInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  /** Day to open with (YYYY-MM-DD); today when not given. */
  readonly initialDay = input<string | null>(null);
  readonly closed = output<void>();

  readonly day = signal('');
  readonly state = signal<LoadState>('idle');
  readonly error = signal<string | null>(null);
  readonly result = signal<CatchUpSpreadResult | null>(null);
  /** Leg ids ticked for spreading. */
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly confirmApply = signal(false);
  readonly confirmUndo = signal<number | null>(null);
  readonly busy = signal(false);
  readonly message = signal<string | null>(null);

  readonly catchUps = computed(() => this.result()?.catch_ups ?? []);
  readonly notSpreadable = computed(() => this.result()?.not_spreadable ?? []);
  readonly applied = computed(() => this.result()?.applied_spreads ?? []);
  readonly selectedCount = computed(() => this.catchUps().filter(c => this.selected().has(c.leg_id)).length);
  readonly today = toInputDate(new Date());

  ngOnInit(): void {
    this.day.set(this.initialDay() || this.today);
    this.preview();
  }

  setDay(value: string): void {
    this.day.set(value);
    this.preview();
  }

  preview(): void {
    const day = parseInputDate(this.day());
    if (!day) {
      this.error.set('Pick a day.');
      this.state.set('error');
      return;
    }
    this.state.set('loading');
    this.error.set(null);
    this.confirmApply.set(false);
    this.confirmUndo.set(null);
    this.api
      .catchUpSpread(this.siteId(), day)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.result.set(res);
          // Tick every catch-up without a warning; a warning (probably a meter jump) needs a deliberate tick.
          this.selected.set(new Set(res.catch_ups.filter(c => !c.warnings?.length).map(c => c.leg_id)));
          this.state.set('ready');
        },
        error: err => {
          this.error.set(errorText(err));
          this.state.set('error');
        },
      });
  }

  toggle(item: CatchUpPreview): void {
    const next = new Set(this.selected());
    if (next.has(item.leg_id)) next.delete(item.leg_id);
    else next.add(item.leg_id);
    this.selected.set(next);
    this.confirmApply.set(false);
  }

  toggleAll(): void {
    const all = this.catchUps().map(c => c.leg_id);
    this.selected.set(this.selectedCount() === all.length ? new Set() : new Set(all));
    this.confirmApply.set(false);
  }

  apply(): void {
    const day = parseInputDate(this.day());
    const legs = this.catchUps().filter(c => this.selected().has(c.leg_id)).map(c => c.leg_id);
    if (!day || !legs.length) return;
    this.busy.set(true);
    this.message.set(null);
    this.api
      .catchUpSpread(this.siteId(), day, legs, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.busy.set(false);
          const spreads = res.spreads ?? [];
          const hours = spreads.reduce((sum, s) => sum + s.hours, 0);
          this.message.set(`Spread ${spreads.length} catch-up hour(s) over ${hours} hours. The day totals were recomputed.`);
          this.preview();
        },
        error: err => {
          this.busy.set(false);
          this.confirmApply.set(false);
          this.message.set('Not spread: ' + errorText(err));
        },
      });
  }

  undo(spread: AppliedSpread): void {
    this.busy.set(true);
    this.message.set(null);
    this.api
      .undoCatchUpSpread(spread.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.busy.set(false);
          this.message.set(`Undone: ${spread.aisle_name} ${hourOf(spread.catch_up_at)} is back to ${spread.original_kwh} kWh `
            + `(${res.estimated_hours_removed} estimated hours removed).`);
          this.preview();
        },
        error: err => {
          this.busy.set(false);
          this.confirmUndo.set(null);
          this.message.set('Not undone: ' + errorText(err));
        },
      });
  }

  readonly hourOf = hourOf;
  readonly shortDate = shortDate;
}

/** "2026/11/16 09:00" -> "16 Nov 09:00" */
function shortDate(value: string): string {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})(?: (\d{2}:\d{2}))?/.exec(value || '');
  if (!m) return value;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  return `${Number(m[3])} ${month}${m[4] ? ' ' + m[4] : ''}`;
}

function hourOf(value: string): string {
  return shortDate(value);
}

function toInputDate(d: Date): string {
  return toApiDate(d).replace(/\//g, '-');
}

function parseInputDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function errorText(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 403) return 'only Super Admin users can spread catch-up hours.';
    return err.error?.error || err.error?.detail || `server error (${err.status || 'no connection'})`;
  }
  return 'unexpected error';
}
