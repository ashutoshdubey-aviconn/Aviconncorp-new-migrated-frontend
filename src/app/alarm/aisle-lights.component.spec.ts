import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from 'src/environments/environment';

import { AisleLightsComponent } from './aisle-lights.component';
import { AisleLights } from './alarm-api.service';

const BASE = environment.alarmApiUrl;

function payload(change: Partial<AisleLights> = {}): AisleLights {
  return {
    status: 200, site_id: 114, site_name: 'Lights site', buffer_percent: 20, nl_operation_hours: 12,
    aisles: [
      { aisle_id: 1, leg_id: '101', aisle_name: 'F1-A-Block', is_active: true, data_site_id: 114, buffer_percent: 20,
        groups: [{ id: 5, label: 'Tube', watt: 20, count: 40 }, { id: 6, label: 'Highbay', watt: 200, count: 10 }],
        supply: 'NL', hours: 12, lights: 50, connected_kw: 2.8, expected_daily_kwh: 33.6, max_daily_kwh: 40.32,
        max_hourly_kwh: 3.36 },
      { aisle_id: 2, leg_id: '102', aisle_name: 'F1-A-EL', is_active: true, data_site_id: 114, buffer_percent: 20,
        groups: [], supply: 'EL', hours: 24, lights: 0, connected_kw: 0, expected_daily_kwh: null,
        max_daily_kwh: null, max_hourly_kwh: null },
    ],
    totals: { lights: 50, connected_kw: 2.8, expected_daily_kwh: 33.6, max_daily_kwh: 40.32 },
    ...change,
  };
}

describe('AisleLightsComponent', () => {
  let fixture: ComponentFixture<AisleLightsComponent>;
  let component: AisleLightsComponent;
  let http: HttpTestingController;

  function flushLoad(body = payload()) {
    const req = http.expectOne(r => r.url === BASE + 'aisleLights/' && r.method === 'GET');
    expect(req.request.params.get('site_id')).toBe('114');
    req.flush(body);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AisleLightsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    localStorage.setItem('token', 'test-token');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AisleLightsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('siteId', 114);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows each aisle with its lights and max units', () => {
    flushLoad();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('40 × 20 W Tube, 10 × 200 W Highbay');
    expect(text).toContain('40.32');
    expect(text).toContain('Not entered');
    expect(text).toContain('50 lights');
  });

  it('edits an aisle: add a group, save, shows the new limits', () => {
    flushLoad();
    component.edit(component.data()!.aisles[1]);
    component.setGroup(0, 'count', '10');
    component.setGroup(0, 'watt', '40');
    component.addGroup();
    component.setGroup(1, 'watt', 200);
    component.setGroup(1, 'label', 'Highbay');
    expect(component.draftKw()).toBeCloseTo(0.6, 3);
    component.save(component.data()!.aisles[1]);
    const req = http.expectOne(r => r.url === BASE + 'aisleLights/' && r.method === 'POST');
    expect(req.request.body).toEqual({ site_id: 114, aisle_id: 2, groups: [
      { label: '', watt: 40, count: 10 }, { label: 'Highbay', watt: 200, count: 1 }] });
    req.flush({ ...payload(), msg: 'Lights saved for F1-A-EL.' });
    expect(component.editing()).toBeNull();
    expect(component.message()).toBe('Lights saved for F1-A-EL.');
  });

  it('shows the server message when a group is invalid and keeps the editor open', () => {
    flushLoad();
    component.edit(component.data()!.aisles[0]);
    component.setGroup(0, 'watt', 0);
    component.save(component.data()!.aisles[0]);
    http.expectOne(r => r.method === 'POST').flush({ status: 400, msg: 'Group 1: watt must be a whole number from 1 to 5000.' },
                                                   { status: 400, statusText: 'Bad Request' });
    expect(component.saveError()).toContain('Group 1: watt');
    expect(component.editing()).toBe(1);
  });

  it('saves the buffer %', () => {
    flushLoad();
    component.buffer.set(30);
    component.saveBuffer();
    const req = http.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ site_id: 114, buffer_percent: 30 });
    req.flush(payload({ buffer_percent: 30, msg: 'Buffer set to 30%.' }));
    expect(component.data()!.buffer_percent).toBe(30);
  });

  it('explains a 403', () => {
    http.expectOne(r => r.url === BASE + 'aisleLights/').flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Only Super Admin users');
  });
});
