import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, RecoveryRequest, SyncState, SyncStatus, SyncStatusRow, apiDate } from './alarm-api.service';

type LoadState = 'loading' | 'ready' | 'error';

export const SYNC_LABELS: Record<SyncState, string> = {
  failed: 'Failed', missing: 'Missing', late: 'Late', recovery_requested: 'Recovery requested',
  recovery_received: 'Recovery received', recovered: 'Recovered', healthy: 'Healthy', unknown: 'Unknown',
};
/** Problems first. */
const SYNC_ORDER: SyncState[] = ['failed', 'missing', 'late', 'recovery_requested', 'recovery_received', 'recovered', 'healthy', 'unknown'];
const PROBLEMS: ReadonlySet<SyncState> = new Set(['failed', 'missing', 'late']);
const HISTORY_PAGE = 20;

/**
 * Data sync (Super_Admin): whether each aisle (consumption) and power source (supply / load) of a
 * site is sending its data, and the recovery requests asked from its gateways for the gaps.
 * Backend: GET syncStatus/ and recoveryHistory/ (read-only).
 */
@Component({
  selector: 'app-sync-status',
  templateUrl: './sync-status.component.html',
  styleUrls: ['./alarm.component.css', './sync-status.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatProgressSpinnerModule],
})
export class SyncStatusComponent implements OnInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly siteId = input.required<number>();
  readonly siteName = input<string | null>(null);
  readonly closed = output<void>();

  readonly labels = SYNC_LABELS;
  readonly apiDate = apiDate;
  readonly state = signal<LoadState>('loading');
  readonly error = signal<string | null>(null);
  readonly status = signal<SyncStatus | null>(null);
  /** Filter of the table: one state, or null for all. */
  readonly filter = signal<SyncState | null>(null);

  readonly historyState = signal<LoadState>('loading');
  readonly history = signal<RecoveryRequest[]>([]);
  readonly historyCount = signal(0);
  readonly historyStatus = signal('');
  readonly historyOffset = signal(0);
  readonly pageSize = HISTORY_PAGE;

  /** States that occur on this site, with their count, problems first. */
  readonly chips = computed(() => {
    const counts = this.status()?.counts;
    return counts ? SYNC_ORDER.filter(s => counts[s]).map(s => ({ state: s, count: counts[s] })) : [];
  });
  readonly problems = computed(() => (this.status()?.data ?? []).filter(r => PROBLEMS.has(r.sync_status)).length);
  readonly rows = computed(() => {
    const rows = [...(this.status()?.data ?? [])].sort(
      (a, b) => SYNC_ORDER.indexOf(a.sync_status) - SYNC_ORDER.indexOf(b.sync_status));
    const f = this.filter();
    return f ? rows.filter(r => r.sync_status === f) : rows;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.state.set('loading');
    this.api.syncStatus(this.siteId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: s => { this.status.set(s); this.state.set('ready'); },
        error: (err: HttpErrorResponse) => { this.error.set(errorText(err)); this.state.set('error'); },
      });
    this.loadHistory();
  }

  loadHistory(): void {
    this.historyState.set('loading');
    this.api.recoveryHistory(this.siteId(), {
      status: this.historyStatus() || undefined, limit: HISTORY_PAGE, offset: this.historyOffset(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.history.set(page.results);
          this.historyCount.set(page.count);
          this.historyState.set('ready');
        },
        error: () => this.historyState.set('error'),
      });
  }

  setFilter(state: SyncState | null): void {
    this.filter.set(this.filter() === state ? null : state);
  }

  setHistoryStatus(value: string): void {
    this.historyStatus.set(value);
    this.historyOffset.set(0);
    this.loadHistory();
  }

  page(step: number): void {
    const next = this.historyOffset() + step * HISTORY_PAGE;
    if (next < 0 || next >= this.historyCount()) return;
    this.historyOffset.set(next);
    this.loadHistory();
  }

  isProblem(row: SyncStatusRow): boolean {
    return PROBLEMS.has(row.sync_status);
  }

  /** The row is in sync again: its gap / recovery details are history, not a live problem. */
  isPast(row: SyncStatusRow): boolean {
    return row.sync_status === 'healthy' || row.sync_status === 'recovered';
  }

  /** "3 of 5 hours" for rows with a gap, else "". */
  slots(row: SyncStatusRow): string {
    return row.missing_slots ? `${row.recovered_slots} of ${row.missing_slots} h recovered` : '';
  }
}

function errorText(err: HttpErrorResponse): string {
  if (err.status === 403) return 'Only Super Admin users can see the sync status.';
  return err.error?.msg || err.error?.detail || err.message || 'Request failed.';
}
