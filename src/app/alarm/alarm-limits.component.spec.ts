import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from 'src/environments/environment';

import { AlarmLimitsComponent } from './alarm-limits.component';
import { AlarmLimits } from './alarm-api.service';

const URL = environment.alarmApiUrl + 'alarmLimits/';

function payload(change: Partial<AlarmLimits> = {}): AlarmLimits {
  return {
    status: 200, site_id: 200, site_name: 'Highbay',
    settings: { limits_sample_days: 7, high_consumption_gap_percent: 50, light_buffer_percent: 20, light_buffer_manual: true },
    aisles: [
      { aisle_id: 1259, leg_id: '1259', aisle_name: 'HB-LDB1', is_active: true, baseline: 204.92, baseline_from: '2026/11/01',
        normal_from: '2026/11/01', normal_to: '2026/11/07', normal_days: 'first', normal_daily_kwh: 100, high_consumption_units: 152.46,
        bypass_units: 204.92, limits_manual: false, state: 'worked out' },
      { aisle_id: 1260, leg_id: '1260', aisle_name: 'HB-LDB2&3', is_active: true, baseline: 69.62, baseline_from: '2026/11/01',
        normal_from: null, normal_to: null, normal_days: 'recent', normal_daily_kwh: null, high_consumption_units: 40,
        bypass_units: 69.62, limits_manual: true, state: 'typed' },
    ],
    ...change,
  };
}

describe('AlarmLimitsComponent', () => {
  let fixture: ComponentFixture<AlarmLimitsComponent>;
  let component: AlarmLimitsComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AlarmLimitsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    localStorage.setItem('token', 'test-token');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AlarmLimitsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('siteId', 200);
    fixture.detectChanges();
    const req = http.expectOne(r => r.url === URL && r.method === 'GET');
    expect(req.request.params.get('site_id')).toBe('200');
    req.flush(payload());
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows each aisle with its normal use, High and Bypassed limits and state', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('2026/11/01 – 2026/11/07');
    expect(text).toContain('204.92');
    expect(text).toContain('first days');
    expect(text).toContain('worked out');
    expect(text).toContain('Back to automatic');
    expect(text).toContain('typed');
  });

  it('saves a typed limit, sets one back to automatic, and saves the settings', () => {
    const row = component.data()!.aisles[0];
    component.setTyped(row, '175');
    expect(component.canSaveLimit(row)).toBeTrue();
    component.saveLimit(row);
    let req = http.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ site_id: 200, aisle_id: 1259, high_consumption_units: 175 });
    req.flush(payload({ msg: 'HB-LDB1: High Consumption limit set to 175 kWh/day (typed).' }));
    expect(component.message()).toContain('175');

    component.backToAuto(component.data()!.aisles[1]);
    req = http.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ site_id: 200, aisle_id: 1260, auto: true });
    req.flush(payload());

    component.days.set('5');
    component.percent.set('40');
    expect(component.settingsChanged()).toBeTrue();
    component.saveSettings();
    req = http.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ site_id: 200, settings: { limits_sample_days: 5, high_consumption_gap_percent: 40 } });
    req.flush(payload());
  });

  it('recalculates, puts the light buffer back to automatic and shows server errors', () => {
    component.recalculate();
    http.expectOne(r => r.method === 'POST' && r.body.recalculate === true).flush(payload());
    component.bufferAuto();
    http.expectOne(r => r.method === 'POST' && r.body.light_buffer_auto === true)
      .flush({ status: 400, msg: 'limits_sample_days must be from 5 to 7.' }, { status: 400, statusText: 'Bad Request' });
    expect(component.saveError()).toContain('5 to 7');
  });
});
