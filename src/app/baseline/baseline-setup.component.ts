import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { BaselineAisle, BaselineLightGroup, BaselinePlan, BaselineSetupRequest, BaselineSetupService } from './baseline-setup.service';
import { AisleLightsComponent } from '../alarm/aisle-lights.component';
import { AlarmLimitsComponent } from '../alarm/alarm-limits.component';
import { AisleLights } from '../alarm/alarm-api.service';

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
  imports: [DecimalPipe, MatProgressSpinnerModule, AisleLightsComponent, AlarmLimitsComponent],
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
  /** Lights edited here, per leg (sent with Set baseline); aisles not edited keep their saved lights. */
  readonly lightDrafts = signal<Record<string, BaselineLightGroup[]>>({});
  /** Aisle whose lights editor is open, and its working copy. */
  readonly editingLights = signal<string | null>(null);
  readonly lightEdit = signal<BaselineLightGroup[]>([]);
  /** Buffer % for other loads on top of the lights (shown from the site; sent only when changed). */
  readonly bufferPct = signal('');
  readonly commonWatts = [18, 20, 24, 36, 40, 60, 100, 150, 200];
  /** The Lights & Max Units panel shown inside the Automatic baseline (demo, 2026-12-02; the site
   *  page keeps its own button). */
  readonly showLights = signal(true);
  /** Alarm limits after going live, shown inside the Automatic baseline (2026-12-02). */
  readonly showLimits = signal(true);
  /** Aisles left out of this baseline (all ticked by default); only ticked ones get a baseline
   *  and are set active (2026-12-02). */
  readonly excluded = signal<Set<string>>(new Set());
  /** Customer users see the site (Site.is_visible); null until Calculate shows the current value. */
  readonly visible = signal<boolean | null>(null);
  /** Live date (YYYY-MM-DD; empty = keep the site's, else the start date). */
  readonly liveDate = signal('');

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
    (this.plan()?.aisles ?? []).filter(a => this.isIncluded(a)).reduce((sum, a) => sum + (this.parsed(a.leg_id) ?? 0), 0));
  readonly includedCount = computed(() =>
    (this.plan()?.aisles ?? []).filter(a => !this.excluded().has(a.leg_id)).length);

  /** Plan errors the edited cells resolve ("no usable sample day - give an override"). */
  readonly blockingErrors = computed(() => {
    const plan = this.plan();
    if (!plan) return [];
    return plan.errors.filter(e => {
      const aisle = plan.aisles.find(a => e.includes(`(${a.leg_id})`));
      if (aisle && this.excluded().has(aisle.leg_id)) return false;   // not in this baseline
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
  readonly bufferError = computed(() => {
    const raw = this.bufferPct().trim();
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 && n <= 500 ? null : 'Buffer must be a whole number from 0 to 500 %.';
  });
  /** Aisles whose lights are changed here (count for the confirmation). */
  readonly lightsChanged = computed(() => Object.keys(this.lightDrafts()).length);
  readonly canApply = computed(() => !!this.plan() && !this.blockingErrors().length && !this.invalidCells().length
    && !this.emailError() && !this.bufferError() && this.editingLights() === null && !this.busy()
    && this.includedCount() > 0 && this.state() === 'ready');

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
        this.excluded.set(new Set());
        const siteNow = res.plan.site_settings?.current;
        if (siteNow && this.visible() === null) this.visible.set(siteNow.is_visible);
        if (siteNow?.live_date && !this.liveDate()) this.liveDate.set(siteNow.live_date.replace(/\//g, '-'));
        if (!this.bufferPct() && res.plan.light_buffer_percent) {
          this.bufferPct.set(String(res.plan.light_buffer_percent.current));
        }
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
        this.lightDrafts.set({});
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

  /** Light groups of an aisle as they will be saved: edited here, else the saved ones. */
  lightGroups(a: BaselineAisle): BaselineLightGroup[] {
    return this.lightDrafts()[a.leg_id] ?? a.lights?.groups ?? [];
  }

  lightsText(a: BaselineAisle): string {
    return this.lightGroups(a).map(g => `${g.count} × ${g.watt} W${g.label ? ' ' + g.label : ''}`).join(', ');
  }

  /** Max units per day the lights allow: kW x hours x (1 + buffer %); null without lights. */
  maxUnits(a: BaselineAisle): number | null {
    const groups = this.lightGroups(a);
    if (!groups.length || !a.hours) return null;
    const kw = groups.reduce((sum, g) => sum + g.watt * g.count, 0) / 1000;
    return kw * a.hours * (1 + this.buffer() / 100);
  }

  /** The baseline in the cell is above what the lights allow. */
  aboveMax(a: BaselineAisle): boolean {
    const max = this.maxUnits(a);
    const v = this.parsed(a.leg_id);
    return max !== null && v !== null && v > max;
  }

  isIncluded(a: BaselineAisle): boolean {
    return !this.excluded().has(a.leg_id);
  }

  toggleInclude(a: BaselineAisle): void {
    const next = new Set(this.excluded());
    if (next.has(a.leg_id)) next.delete(a.leg_id); else next.add(a.leg_id);
    this.excluded.set(next);
    this.confirm.set(false);
  }

  /** Tick or untick every aisle. */
  includeAll(on: boolean): void {
    this.excluded.set(on ? new Set() : new Set((this.plan()?.aisles ?? []).map(a => a.leg_id)));
    this.confirm.set(false);
  }

  /** Lights saved in the embedded Lights & Max Units panel: show them in the table without a new
   *  Calculate (lights edited here and not yet sent stay as they are). */
  lightsSaved(d: AisleLights): void {
    const plan = this.plan();
    if (!plan) return;
    const byLeg = new Map(d.aisles.map(r => [String(r.leg_id), r]));
    const oldBuffer = plan.light_buffer_percent?.current;
    this.plan.set({
      ...plan,
      light_buffer_percent: { current: d.buffer_percent, new: plan.light_buffer_percent?.new ?? null },
      aisles: plan.aisles.map(a => {
        const r = byLeg.get(a.leg_id);
        if (!r) return a;
        return { ...a, lights: {
          groups: r.groups.map(g => ({ label: g.label, watt: g.watt, count: g.count })), changed: false,
          lights: r.lights, connected_kw: r.connected_kw, expected_daily_kwh: r.expected_daily_kwh,
          max_daily_kwh: r.max_daily_kwh, max_hourly_kwh: r.max_hourly_kwh } };
      }),
    });
    if (oldBuffer === undefined || this.bufferPct() === String(oldBuffer)) this.bufferPct.set(String(d.buffer_percent));
  }

  /** The server already warned about this (avoid the same warning twice). */
  hasServerMaxWarning(a: BaselineAisle): boolean {
    return a.warnings.some(w => w.includes('above the max the lights allow'));
  }

  lightsEdited(a: BaselineAisle): boolean {
    return a.leg_id in this.lightDrafts();
  }

  editLights(a: BaselineAisle): void {
    const groups = this.lightGroups(a);
    this.lightEdit.set(groups.length ? groups.map(g => ({ ...g })) : [{ label: '', watt: 20, count: 1 }]);
    this.editingLights.set(a.leg_id);
    this.confirm.set(false);
  }

  addLightGroup(): void {
    this.lightEdit.update(groups => [...groups, { label: '', watt: 20, count: 1 }]);
  }

  removeLightGroup(index: number): void {
    this.lightEdit.update(groups => groups.filter((_, i) => i !== index));
  }

  setLightGroup(index: number, field: keyof BaselineLightGroup, value: string): void {
    this.lightEdit.update(groups => groups.map((g, i) =>
      i !== index ? g : { ...g, [field]: field === 'label' ? value : Number(value) }));
  }

  /** Problem in the open editor (whole numbers: watt 1-5000, count 1-100000), or null. */
  readonly lightEditError = computed(() => {
    for (const [i, g] of this.lightEdit().entries()) {
      if (!Number.isInteger(g.watt) || g.watt < 1 || g.watt > 5000) return `Group ${i + 1}: watt must be a whole number from 1 to 5000.`;
      if (!Number.isInteger(g.count) || g.count < 1 || g.count > 100000) return `Group ${i + 1}: count must be a whole number from 1 to 100000.`;
    }
    return null;
  });

  lightEditKw(): number {
    return this.lightEdit().reduce((sum, g) => sum + (g.watt || 0) * (g.count || 0), 0) / 1000;
  }

  doneLights(): void {
    const leg = this.editingLights();
    if (leg === null || this.lightEditError()) return;
    this.lightDrafts.set({ ...this.lightDrafts(), [leg]: this.lightEdit().map(g => ({ ...g, label: g.label.trim() })) });
    this.editingLights.set(null);
  }

  cancelLights(): void {
    this.editingLights.set(null);
  }

  private buffer(): number {
    const raw = this.bufferPct().trim();
    const n = Number(raw);
    if (raw !== '' && Number.isFinite(n)) return n;
    return this.plan()?.light_buffer_percent?.current ?? 20;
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
    const included = (leg: string) => !this.excluded().has(leg);
    const lights = Object.fromEntries(Object.entries(this.lightDrafts()).filter(([leg]) => included(leg)));
    if (Object.keys(lights).length) body.lights = lights;
    const current = this.plan()?.light_buffer_percent?.current;
    if (this.bufferPct().trim() !== '' && !this.bufferError() && Number(this.bufferPct()) !== current) {
      body.light_buffer_percent = Number(this.bufferPct());
    }
    if (apply) {
      if (this.excluded().size) body.legs = (this.plan()?.aisles ?? []).map(a => a.leg_id).filter(included);
      const overrides = Object.fromEntries(Object.entries(this.overrides()).filter(([leg]) => included(leg)));
      if (Object.keys(overrides).length) body.overrides = overrides;
      const current = this.plan()?.site_settings?.current;
      if (this.visible() !== null && this.visible() !== current?.is_visible) body.site_visible = this.visible()!;
      if (this.liveDate() && toApiDate(this.liveDate()) !== current?.live_date) body.live_date = toApiDate(this.liveDate());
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
