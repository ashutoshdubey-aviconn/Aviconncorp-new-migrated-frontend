import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, AppliedSpread, SpikeHourPreview, ConsumptionSpikeSpreadResult, SpreadHour, toApiDate } from './alarm-api.service';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Consumption spike spread (Super_Admin): when a gateway service stops, nothing is saved and its first
 * hour back carries the whole gap's energy (a Consumption Spike "spike hour"). This panel previews
 * those hours for a site and day, spreads the ticked ones evenly over the gap (empty hours and
 * ERROR404 hours) as real readings (backend: POST consumptionSpikeSpread/, docs/consumption/CONSUMPTION_SPIKE_SPREAD.md
 * in the backend repo), lists spike hours still waiting for sync / recovery, shows each spread as
 * Manual or Automatic (night job), allows Undo for 5 days and shows the spread history.
 * Confirmations are inline (no browser dialogs).
 */
@Component({
  selector: 'app-consumption-spike-spread',
  templateUrl: './consumption-spike-spread.component.html',
  styleUrls: ['./alarm.component.css', './consumption-spike-spread.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatProgressSpinnerModule],
})
export class ConsumptionSpikeSpreadComponent implements OnInit {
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
  readonly result = signal<ConsumptionSpikeSpreadResult | null>(null);
  /** Leg ids ticked for spreading. */
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly confirmApply = signal(false);
  readonly confirmUndo = signal<number | null>(null);
  readonly busy = signal(false);
  readonly message = signal<string | null>(null);

  readonly spikeHours = computed(() => this.result()?.spike_hours ?? []);
  readonly waiting = computed(() => this.result()?.waiting ?? []);
  readonly notSpreadable = computed(() => this.result()?.not_spreadable ?? []);
  readonly applied = computed(() => this.result()?.applied_spreads ?? []);
  readonly selectedCount = computed(() => this.spikeHours().filter(c => this.selected().has(c.leg_id)).length);
  readonly today = toInputDate(new Date());

  /** Spread history (all spreads of the site between two days). */
  readonly showHistory = signal(false);
  readonly historyFrom = signal(toInputDate(new Date(Date.now() - 30 * 86400000)));
  readonly historyTo = signal(this.today);
  readonly historyState = signal<LoadState>('idle');
  readonly historyError = signal<string | null>(null);
  readonly history = signal<AppliedSpread[]>([]);
  /** Spread whose hours are shown. */
  readonly expanded = signal<number | null>(null);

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
      .consumptionSpikeSpread(this.siteId(), day)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.result.set(res);
          // Tick every clear spike hour; one that needs a manual spread (a doubt) needs a deliberate tick.
          this.selected.set(new Set(res.spike_hours.filter(c => !c.warnings?.length).map(c => c.leg_id)));
          this.state.set('ready');
        },
        error: err => {
          this.error.set(errorText(err));
          this.state.set('error');
        },
      });
  }

  toggle(item: SpikeHourPreview): void {
    const next = new Set(this.selected());
    if (next.has(item.leg_id)) next.delete(item.leg_id);
    else next.add(item.leg_id);
    this.selected.set(next);
    this.confirmApply.set(false);
  }

  toggleAll(): void {
    const all = this.spikeHours().map(c => c.leg_id);
    this.selected.set(this.selectedCount() === all.length ? new Set() : new Set(all));
    this.confirmApply.set(false);
  }

  apply(): void {
    const day = parseInputDate(this.day());
    const legs = this.spikeHours().filter(c => this.selected().has(c.leg_id)).map(c => c.leg_id);
    if (!day || !legs.length) return;
    this.busy.set(true);
    this.message.set(null);
    this.api
      .consumptionSpikeSpread(this.siteId(), day, legs, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.busy.set(false);
          const spreads = res.spreads ?? [];
          const hours = spreads.reduce((sum, s) => sum + s.hours, 0);
          this.message.set(`Spread ${spreads.length} spike hour(s) over ${hours} hours. The day totals were recomputed.`);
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
      .undoSpikeSpread(spread.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.busy.set(false);
          const hours = res.hours_reverted ?? res.estimated_hours_removed;
          this.message.set(`Undone: ${spread.aisle_name} ${hourOf(spread.spike_at)} is back to ${spread.original_kwh} kWh `
            + `(${hours} gap hours put back).`);
          this.preview();
          if (this.showHistory()) this.loadHistory();
        },
        error: err => {
          this.busy.set(false);
          this.confirmUndo.set(null);
          this.message.set('Not undone: ' + errorText(err));
        },
      });
  }

  toggleHistory(): void {
    this.showHistory.set(!this.showHistory());
    if (this.showHistory() && this.historyState() === 'idle') this.loadHistory();
  }

  setHistoryRange(from: string, to: string): void {
    this.historyFrom.set(from);
    this.historyTo.set(to);
    this.loadHistory();
  }

  loadHistory(): void {
    const from = parseInputDate(this.historyFrom());
    const to = parseInputDate(this.historyTo());
    if (!from || !to) {
      this.historyError.set('Pick both days.');
      this.historyState.set('error');
      return;
    }
    this.historyState.set('loading');
    this.api
      .spreadHistory(this.siteId(), from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.history.set(res.spreads);
          this.historyState.set('ready');
        },
        error: err => {
          this.historyError.set(errorText(err));
          this.historyState.set('error');
        },
      });
  }

  toggleHours(spread: AppliedSpread): void {
    this.expanded.set(this.expanded() === spread.id ? null : spread.id);
  }

  /** "Manual · AVCadmin" or "Automatic". */
  modeLabel(spread: AppliedSpread): string {
    return spread.mode === 'automatic' ? 'Automatic' : `Manual${spread.applied_by ? ' · ' + spread.applied_by : ''}`;
  }

  kindLabel(hour: SpreadHour): string {
    return hour.kind === 'spike_hour' ? 'Spike hour' : hour.kind === 'no_data' ? 'No data (ERROR404)' : 'No row';
  }

  /** "2026-11-14T20:00:00" -> "14 Nov 20:00" */
  hourText(at: string): string {
    return shortDate(at.replace('T', ' ').replace(/-/g, '/').slice(0, 16));
  }

  readonly hourOf = hourOf;
  readonly shortDate = shortDate;
  readonly warningParts = warningParts;
}

export interface WarningPart { text: string; kind: 'after' | 'normal' | null; }

/** Spike warning split into pieces so the after-spread value shows red and the normal value green:
 * "share 5.22 kWh ... normal hour (0.44)" and "a spread day would be 125.3 kWh, ... daily average is 11.0 kWh". */
export function warningParts(warning: string): WarningPart[] {
  const parts: WarningPart[] = [];
  const re = /(?<=share |would be )\d+(?:\.\d+)?(?: kWh)?|(?<=normal hour \(|daily average is )\d+(?:\.\d+)?(?: kWh)?/g;
  let last = 0;
  for (const m of (warning || '').matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: warning.slice(last, at), kind: null });
    const before = warning.slice(0, at);
    parts.push({ text: m[0], kind: /(share |would be )$/.test(before) ? 'after' : 'normal' });
    last = at + m[0].length;
  }
  if (last < (warning || '').length) parts.push({ text: warning.slice(last), kind: null });
  return parts;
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
    if (err.status === 403) return 'only Super Admin users can spread spike hours.';
    return err.error?.error || err.error?.detail || `server error (${err.status || 'no connection'})`;
  }
  return 'unexpected error';
}
