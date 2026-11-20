import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from 'src/environments/environment';

import { SyncStatusComponent } from './sync-status.component';
import { SyncStatusRow } from './alarm-api.service';

const BASE = environment.alarmApiUrl;

function row(id: number, sync: SyncStatusRow['sync'], recovery: SyncStatusRow['recovery'],
             change: Partial<SyncStatusRow> = {}): SyncStatusRow {
  return {
    id, home_gateway_id: 'gw_1', object_type: 'aisle', object_name: `Aisle ${id}`, leg_id: String(id), power_source: null,
    sync, sync_display: sync, last_sync_at: '2026-11-20T09:00:00', recovery, recovery_display: recovery,
    last_recovered_at: null, attempts: 0, max_attempts: 3, last_requested_at: null, ...change,
  };
}

describe('SyncStatusComponent', () => {
  let fixture: ComponentFixture<SyncStatusComponent>;
  let component: SyncStatusComponent;
  let http: HttpTestingController;

  function flushHistory(count = 25, status = '') {
    const req = http.expectOne(r => r.url === BASE + 'recoveryHistory/');
    expect(req.request.params.get('site_id')).toBe('114');
    expect(req.request.params.get('status')).toBe(status || null);
    req.flush({ status: 200, site_id: 114, count, limit: 20, offset: Number(req.request.params.get('offset')),
      results: [{ id: 9, recovery_type: 'hourly_consumption', recovery_type_display: 'Hourly Consumption',
        status: 'failed', gateway_id: 'gw_1', object_name: 'Aisle 1', leg_id: '1', power_source: null,
        missing_from: '2026-11-20T05:00:00', missing_to: '2026-11-20T08:00:00', expected_slots: 4, recovered_slots: 0,
        error_slots: 0, attempt: 3, requested_at: '2026-11-20T09:00:00', response_received_at: null, applied_at: null,
        verified_at: null, failed_reason: 'no answer', catch_up_at: null, is_active: true }] });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(SyncStatusComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('siteId', 114);
    fixture.detectChanges();
    http.expectOne(r => r.url === BASE + 'syncStatus/' && r.params.get('site_id') === '114').flush({
      status: 200, site_id: 114, site_name: 'Site', total: 3,
      counts: { sync: { synced: 2, syncing: 1, unknown: 0 },
                recovery: { not_needed: 1, recovered: 1, not_received: 1, received: 0 } },
      data: [row(1, 'synced', 'recovered', { last_recovered_at: '2026-11-19T10:00:00' }),
             row(2, 'syncing', 'not_received', { attempts: 3, last_requested_at: '2026-11-20T09:30:00' }),
             row(3, 'synced', 'not_needed')],
    });
    flushHistory();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows Syncing rows first with attempts, and Synced rows with their times', () => {
    expect(component.rows().map(r => r.id)).toEqual([2, 1, 3]);
    expect(component.syncing()).toBe(1);
    expect(component.notReceived()).toBe(1);
    expect(component.chips().map(c => c.value)).toEqual(['syncing', 'synced']);
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('3 of 3');
    expect(text).toContain('last asked 20 Nov, 09:30');
    expect(text).toContain('19 Nov 2026, 10:00');
    expect(text).toContain('Not received');
    expect(component.isProblem(component.rows()[0])).toBeTrue();
    expect(component.isProblem(component.rows()[1])).toBeFalse();
  });

  it('filters by sync and toggles the filter off', () => {
    component.setFilter('syncing');
    expect(component.rows().map(r => r.id)).toEqual([2]);
    component.setFilter('syncing');
    expect(component.rows().length).toBe(3);
  });

  it('filters and pages the recovery requests', () => {
    component.setHistoryStatus('failed');
    flushHistory(25, 'failed');
    component.page(1);
    const req = http.expectOne(r => r.url === BASE + 'recoveryHistory/');
    expect(req.request.params.get('offset')).toBe('20');
    req.flush({ status: 200, site_id: 114, count: 25, limit: 20, offset: 20, results: [] });
    component.page(1);  // past the end: no request
    expect(component.historyOffset()).toBe(20);
  });
});
