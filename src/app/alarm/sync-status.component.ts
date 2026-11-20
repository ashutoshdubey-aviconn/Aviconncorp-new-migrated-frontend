import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, RecoveryRequest, RecoveryValue, SyncStatus, SyncStatusRow, SyncValue, apiDate } from './alarm-api.service';

type LoadState = 'loading' | 'ready' | 'error';

export const SYNC_LABELS: Record<SyncValue, string> = { syncing: 'Syncing', unknown: 'Unknown', synced: 'Synced' };
export const RECOVERY_LABELS: Record<RecoveryValue, string> = {
  not_received: 'Not received', received: 'Received', recovered: 'Recovered', not_needed: 'Not needed',
};
/** Problems first. */
const SYNC_ORDER: SyncValue[] = ['syncing', 'unknown', 'synced'];
const RECOVERY_ORDER: RecoveryValue[] = ['not_received', 'received', 'recovered', 'not_needed'];
const HISTORY_PAGE = 20;

/**
 * Data sync (Super_Admin): per aisle (consumption) and power source (supply / load) of a site:
 *   healthy    -> Synced,  recovery Not needed,   last sync time
 *   gap filled -> Synced,  recovery Recovered,    last recovered time
 *   no data    -> Syncing, recovery Not received, last data time, attempts (times asked from the gateway)
 * Below: the recovery requests asked from the gateways.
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

  readonly syncLabels = SYNC_LABELS;
  readonly recoveryLabels = RECOVERY_LABELS;
  readonly apiDate = apiDate;
  readonly state = signal<LoadState>('loading');
  readonly error = signal<string | null>(null);
  readonly status = signal<SyncStatus | null>(null);
  /** Filter of the table: one sync value, or null for all. */
  readonly filter = signal<SyncValue | null>(null);

  readonly historyState = signal<LoadState>('loading');
  readonly history = signal<RecoveryRequest[]>([]);
  readonly historyCount = signal(0);
  readonly historyStatus = signal('');
  readonly historyOffset = signal(0);
  readonly pageSize = HISTORY_PAGE;

  /** Sync values that occur on this site, with their count, problems first. */
  readonly chips = computed(() => {
    const counts = this.status()?.counts.sync;
    return counts ? SYNC_ORDER.filter(s => counts[s]).map(s => ({ value: s, count: counts[s] })) : [];
  });
  readonly syncing = computed(() => this.status()?.counts.sync.syncing ?? 0);
  readonly notReceived = computed(() => this.status()?.counts.recovery.not_received ?? 0);
  readonly rows = computed(() => {
    const rows = [...(this.status()?.data ?? [])].sort((a, b) =>
      SYNC_ORDER.indexOf(a.sync) - SYNC_ORDER.indexOf(b.sync)
      || RECOVERY_ORDER.indexOf(a.recovery) - RECOVERY_ORDER.indexOf(b.recovery));
    const f = this.filter();
    return f ? rows.filter(r => r.sync === f) : rows;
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

  setFilter(value: SyncValue | null): void {
    this.filter.set(this.filter() === value ? null : value);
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
    return row.sync !== 'synced';
  }
}

function errorText(err: HttpErrorResponse): string {
  if (err.status === 403) return 'Only Super Admin users can see the sync status.';
  return err.error?.msg || err.error?.detail || err.message || 'Request failed.';
}
