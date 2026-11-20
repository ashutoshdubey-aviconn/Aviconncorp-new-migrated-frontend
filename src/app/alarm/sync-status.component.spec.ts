import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from 'src/environments/environment';

import { SyncStatusComponent } from './sync-status.component';
import { SyncStatusRow } from './alarm-api.service';

const BASE = environment.alarmApiUrl;

function row(id: number, sync_status: SyncStatusRow['sync_status'], change: Partial<SyncStatusRow> = {}): SyncStatusRow {
  return {
    id, home_gateway_id: 'gw_1', object_type: 'aisle', object_name: `Aisle ${id}`, aisle_group_id: id, leg_id: String(id),
    power_source: null, sync_status, sync_status_display: sync_status, last_sync_at: '2026-11-20T09:00:00',
    expected_from: null, expected_to: null, missing_slots: 0, recovered_slots: 0, has_data_loss: false, last_error: null,
    last_recovery_requested_at: null, last_recovery_received_at: null, last_recovery_applied_at: null,
    updated_at: null, current_recovery: null, ...change,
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
      counts: { failed: 1, missing: 0, late: 1, recovery_requested: 0, recovery_received: 0, recovered: 0, healthy: 1, unknown: 0 },
      data: [row(1, 'healthy'), row(2, 'failed', { missing_slots: 4, last_error: 'no answer' }), row(3, 'late')],
    });
    flushHistory();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('lists problems first and counts them', () => {
    expect(component.rows().map(r => r.sync_status)).toEqual(['failed', 'late', 'healthy']);
    expect(component.problems()).toBe(2);
    expect(component.chips().map(c => c.state)).toEqual(['failed', 'late', 'healthy']);
    expect(fixture.nativeElement.textContent).toContain('0 of 4 h recovered');
    expect(component.isPast(component.rows()[2])).toBeTrue();
    expect(component.isPast(component.rows()[0])).toBeFalse();
  });

  it('filters by state and toggles the filter off', () => {
    component.setFilter('late');
    expect(component.rows().map(r => r.id)).toEqual([3]);
    component.setFilter('late');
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
