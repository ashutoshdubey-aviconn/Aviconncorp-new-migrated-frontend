import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { BaselineAisle, BaselinePlan, BaselineSetupRequest, BaselineSetupService } from './baseline-setup.service';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';
const MAX_SAMPLE_DAYS = 31;

/**
 * Automatic baseline (Super_Admin): pick sample days -> Calculate (preview,
 * changes nothing) -> check / edit the baseline per aisle -> Set baseline
 * (inline confirmation) -> the backend sets the baselines, aisles active,
 * site live, baseline date, site manager, the site's NL operation hours
 * (optional; NL hourly baseline = daily / those hours) and recalculates daily
 * and hourly baseline and saving from the start date to today.
 */
@Component({
  selector: 'app-baseline-setup',
  templateUrl: './baseline-setup.component.html',
  styleUrls: ['../alarm/alarm.component.css', '../alarm/consumption-spike-spread.component.css', './baseline-setup.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatProgressSpinnerModule],
})
export class BaselineSetupComponent {
  private readonly api = inject(BaselineSetupService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  /** Show the close (X) button; the Baseline page keeps the panel always open. */
  readonly closable = input(true);
  readonly closed = output<void>();
  /** Emitted after a successful apply (the page reloads its baseline data). */
  readonly applied = output<void>();

  readonly today = toInputDate(new Date());
  readonly yesterday = toInputDate(addDays(new Date(), -1));

  readonly sampleFrom = signal(toInputDate(addDays(new Date(), -3)));
  readonly sampleTo = signal(this.yesterday);
  readonly effectiveFrom = signal('');

  readonly state = signal<LoadState>('idle');
  readonly error = signal<string | null>(null);
  readonly plan = signal<BaselinePlan | null>(null);
  /** Baseline per leg as shown in the editable cells (strings while typing). */
  readonly values = signal<Record<string, string>>({});
  readonly managerName = signal('');
  readonly managerContact = signal('');
  readonly managerEmail = signal('');
  /** NL operation hours: empty = keep the site's current hours. */
  readonly opHours = signal('');
  readonly opStart = signal('');
  readonly opEnd = signal('');
  readonly confirm = signal(false);
  readonly busy = signal(false);
  readonly message = signal<string | null>(null);

  readonly days = computed(() => {
    const keys = new Set<string>();
    for (const a of this.plan()?.aisles ?? []) Object.keys(a.days || {}).forEach(k => keys.add(k));
    return Array.from(keys).sort();
  });

  /** Aisles whose cell holds a number different from the API's baseline. */
  readonly overrides = computed(() => {
    const out: Record<string, number> = {};
    for (const a of this.plan()?.aisles ?? []) {
      const v = this.parsed(a.leg_id);
      if (v !== null && v !== a.baseline) out[a.leg_id] = v;
    }
    return out;
  });

  readonly invalidCells = computed(() =>
    (this.plan()?.aisles ?? []).filter(a => {
      const raw = (this.values()[a.leg_id] ?? '').trim();
      return raw !== '' && this.parsed(a.leg_id) === null;
    }).map(a => a.aisle_name));

  readonly siteTotal = computed(() =>
    (this.plan()?.aisles ?? []).reduce((sum, a) => sum + (this.parsed(a.leg_id) ?? 0), 0));

  /** Plan errors the edited cells resolve ("no usable sample day - give an override"). */
  readonly blockingErrors = computed(() => {
    const plan = this.plan();
    if (!plan) return [];
    return plan.errors.filter(e => {
      const aisle = plan.aisles.find(a => e.includes(`(${a.leg_id})`));
      return !(aisle && /give an override/.test(e) && this.parsed(aisle.leg_id) !== null);
    });
  });

  readonly formError = computed(() => validateForm(this.sampleFrom(), this.sampleTo(), this.effectiveFrom(), this.today)
    ?? validateHours(this.opHours(), this.opStart(), this.opEnd()));
  /** The site's operation hours before this setup, as text. */
  readonly currentHours = computed(() => hoursText(this.plan()?.operation_hours?.current ?? null));
  readonly emailError = computed(() => {
    const e = this.managerEmail().trim();
    return e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? 'Enter a valid e-mail or leave it empty.' : null;
  });
  readonly canApply = computed(() => !!this.plan() && !this.blockingErrors().length && !this.invalidCells().length
    && !this.emailError() && !this.busy() && this.state() === 'ready');

  setSampleFrom(v: string) { this.sampleFrom.set(v); this.invalidate(); }
  setSampleTo(v: string) { this.sampleTo.set(v); this.invalidate(); }
  setEffectiveFrom(v: string) { this.effectiveFrom.set(v); this.invalidate(); }
  setOpHours(v: string) { this.opHours.set(v); this.invalidate(); }
  setOpStart(v: string) { this.opStart.set(v); this.invalidate(); }
  setOpEnd(v: string) { this.opEnd.set(v); this.invalidate(); }
  setValue(leg: string, v: string) {
    this.values.set({ ...this.values(), [leg]: v });
    this.confirm.set(false);
  }

  /** Any date change needs a new Calculate. */
  private invalidate() {
    this.plan.set(null);
    this.state.set('idle');
    this.confirm.set(false);
  }

  calculate(): void {
    if (this.formError()) return;
    this.state.set('loading');
    this.error.set(null);
    this.message.set(null);
    this.confirm.set(false);
    this.api.setup(this.request(false)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        this.plan.set(res.plan);
        const vals: Record<string, string> = {};
        for (const a of res.plan.aisles) vals[a.leg_id] = a.baseline === null ? '' : String(a.baseline);
        this.values.set(vals);
        if (!this.effectiveFrom()) this.effectiveFrom.set(res.plan.effective_from.replace(/\//g, '-'));
        // Show the site's current hours in the empty fields (sending them again changes nothing).
        const current = res.plan.operation_hours?.current;
        if (current?.hours && !this.opHours()) {
          this.opHours.set(String(current.hours));
          this.opStart.set(current.start ?? '');
          this.opEnd.set(current.end ?? '');
        }
        this.state.set('ready');
      },
      error: err => {
        this.error.set(errorText(err));
        this.state.set('error');
      },
    });
  }

  apply(): void {
    if (!this.canApply()) return;
    this.busy.set(true);
    this.message.set(null);
    this.api.setup(this.request(true)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        this.busy.set(false);
        this.confirm.set(false);
        const backfill = res.result?.backfill;
        const count = Object.keys(res.result?.baselines ?? {}).length;
        this.message.set(`Baseline set from ${res.plan.effective_from}: ${count} aisles, `
          + `${backfill?.daily ?? 0} daily and ${backfill?.hourly ?? 0} hourly readings updated.`);
        this.plan.set(res.plan);
        this.applied.emit();
      },
      error: err => {
        this.busy.set(false);
        this.confirm.set(false);
        this.message.set('Not set: ' + errorText(err));
      },
    });
  }

  /** Hourly baseline of the value in the cell (kWh/h), or null. */
  hourly(a: BaselineAisle): number | null {
    const v = this.parsed(a.leg_id);
    return v === null || !a.hours ? null : v / a.hours;
  }

  isOverridden(a: BaselineAisle): boolean {
    return a.leg_id in this.overrides();
  }

  value(a: BaselineAisle): string {
    return this.values()[a.leg_id] ?? '';
  }

  private parsed(leg: string): number | null {
    const raw = (this.values()[leg] ?? '').trim();
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  }

  private request(apply: boolean): BaselineSetupRequest {
    const body: BaselineSetupRequest = {
      site_id: this.siteId(),
      sample_from: toApiDate(this.sampleFrom()),
      sample_to: toApiDate(this.sampleTo()),
      apply,
    };
    if (this.effectiveFrom()) body.effective_from = toApiDate(this.effectiveFrom());
    if (this.opHours().trim()) {
      const hours: { hours: number; start?: string; end?: string } = { hours: Number(this.opHours()) };
      if (this.opStart() && this.opEnd()) { hours.start = this.opStart(); hours.end = this.opEnd(); }
      body.operation_hours = hours;
    }
    if (apply) {
      const overrides = this.overrides();
      if (Object.keys(overrides).length) body.overrides = overrides;
      const manager: Record<string, string> = {};
      if (this.managerName().trim()) manager['name'] = this.managerName().trim();
      if (this.managerContact().trim()) manager['contact'] = this.managerContact().trim();
      if (this.managerEmail().trim()) manager['email'] = this.managerEmail().trim();
      if (Object.keys(manager).length) body.site_manager = manager;
    }
    return body;
  }

  readonly shortDay = shortDay;
}

function validateForm(from: string, to: string, effective: string, today: string): string | null {
  if (!from || !to) return 'Pick the first and last sample day.';
  if (from > to) return 'The first sample day must be on or before the last one.';
  if (to >= today) return 'Sample days must be complete days before today.';
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days > MAX_SAMPLE_DAYS) return `At most ${MAX_SAMPLE_DAYS} sample days (now ${days}).`;
  if (effective && effective > today) return 'The baseline cannot start in the future.';
  return null;
}

/** Same rules as the backend: whole hours 1-24; start and end together; their span = the hours. */
export function validateHours(hours: string, start: string, end: string): string | null {
  const h = hours.trim();
  if (!h && !start && !end) return null;
  if (!h) return 'Enter the operation hours (1-24) or clear start and end.';
  const n = Number(h);
  if (!Number.isInteger(n) || n < 1 || n > 24) return 'Operation hours must be a whole number from 1 to 24.';
  if (!!start !== !!end) return 'Give both start and end time, or neither.';
  if (start && end) {
    const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const span = ((mins(end) - mins(start)) % 1440 + 1440) % 1440 || 1440;
    if (span !== n * 60) return `${start}–${end} is ${span / 60} h, not ${n} h.`;
  }
  return null;
}

function hoursText(h: { hours: number | null; start: string | null; end: string | null } | null): string {
  if (!h?.hours) return 'not set (NL aisles use the old working hours)';
  return h.start && h.end ? `${h.hours} h (${h.start}–${h.end})` : `${h.hours} h`;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

function toInputDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** YYYY-MM-DD (date input) -> YYYY/MM/DD (API). */
function toApiDate(v: string): string {
  return v.replace(/-/g, '/');
}

/** "2026/10/29" -> "29 Oct" */
function shortDay(v: string): string {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(v || '');
  if (!m) return v;
  return `${Number(m[3])} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]}`;
}

function errorText(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 403) return 'only Super Admin users can set baselines.';
    if (err.status === 401) return 'please log in again.';
    return err.error?.error || err.error?.detail || `server error (${err.status || 'no connection'})`;
  }
  return 'unexpected error';
}
