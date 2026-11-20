import {
  AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewChild, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AlarmApiService, GatewayHealth, GatewayStatus } from './alarm-api.service';

type StatusFilter = 'all' | GatewayHealth;

/** The gateway's health; servers without `health` give only `status`. */
export function healthOf(g: GatewayStatus): GatewayHealth {
  return g.health ?? (g.status ? 'online' : 'offline');
}

const HEALTH_LABEL: Record<GatewayHealth, string> = { online: 'Online', offline: 'Offline', modbus_issue: 'Gateway Service issue' };
// Problems first: offline, then Gateway Service issue, then online.
const HEALTH_ORDER: Record<GatewayHealth, number> = { offline: 0, modbus_issue: 1, online: 2 };

/** Super-admin list of gateways: online, offline, or Gateway Service issue (pings, no meter data) (gateway-status/). */
@Component({
  selector: 'app-gateway-status',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTableModule, MatPaginatorModule, MatSortModule, MatProgressSpinnerModule],
  templateUrl: './gateway-status.component.html',
  styleUrls: ['./gateway-status.component.css'],
})
export class GatewayStatusComponent implements OnInit, AfterViewInit {
  private readonly api = inject(AlarmApiService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(MatPaginator) paginator?: MatPaginator;
  @ViewChild(MatSort) sort?: MatSort;

  readonly columns = ['status', 'gateway_id', 'site_name', 'customer_name'];
  readonly dataSource = new MatTableDataSource<GatewayStatus>([]);

  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly gateways = signal<GatewayStatus[]>([]);
  readonly statusFilter = signal<StatusFilter>('all');
  readonly search = signal('');
  readonly online = computed(() => this.count('online'));
  readonly offline = computed(() => this.count('offline'));
  readonly modbus = computed(() => this.count('modbus_issue'));
  readonly healthOf = healthOf;

  constructor() {
    this.dataSource.filterPredicate = (g, raw) => {
      const { status, text } = JSON.parse(raw) as { status: StatusFilter; text: string };
      if (status !== 'all' && healthOf(g) !== status) return false;
      if (!text) return true;
      return [g.gateway_id, g.site_name, g.customer_name, String(g.site_id)]
        .some(v => (v ?? '').toLowerCase().includes(text));
    };
    // Offline, then Gateway Service issue first, so problems are at the top.
    this.dataSource.sortingDataAccessor = (g, col) =>
      col === 'status' ? HEALTH_ORDER[healthOf(g)] : ((g as any)[col] ?? '').toString().toLowerCase();
  }

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    if (this.paginator) this.dataSource.paginator = this.paginator;
    if (this.sort) this.dataSource.sort = this.sort;
  }

  load(): void {
    this.state.set('loading');
    // ~100 gateways today; fetch them in one page so filters and sorting cover all of them.
    this.api.gatewayStatus(1000, 0)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          const rows = page?.results ?? [];
          this.gateways.set(rows);
          this.dataSource.data = rows;
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }

  label(g: GatewayStatus): string {
    return HEALTH_LABEL[healthOf(g)];
  }

  /** Tooltip: since when, and the alarm's text. */
  title(g: GatewayStatus): string {
    if (!g.health_detail) return '';
    const since = g.health_since ? new Date(g.health_since).toLocaleString() : '';
    return since ? `Since ${since}: ${g.health_detail}` : g.health_detail;
  }

  private count(health: GatewayHealth): number {
    return this.gateways().filter(g => healthOf(g) === health).length;
  }

  setStatus(status: StatusFilter): void {
    this.statusFilter.set(status);
    this.applyFilter();
  }

  setSearch(value: string): void {
    this.search.set(value.trim().toLowerCase());
    this.applyFilter();
  }

  private applyFilter(): void {
    this.dataSource.filter = JSON.stringify({ status: this.statusFilter(), text: this.search() });
    this.paginator?.firstPage();
  }
}
