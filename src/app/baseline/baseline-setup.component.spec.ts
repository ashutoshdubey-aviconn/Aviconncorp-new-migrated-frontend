import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';

import { BaselineSetupComponent, validateHours } from './baseline-setup.component';
import { BaselineSetupResult } from './baseline-setup.service';
import { AisleLights } from '../alarm/alarm-api.service';

const url = environment.alarmApiUrl + 'baselineSetup/';

const PREVIEW: BaselineSetupResult = {
  status: 200,
  applied: false,
  plan: {
    site_id: 198, site_name: 'Yusen Logistics Inventory-Savings Indore',
    sample_from: '2026/10/29', sample_to: '2026/10/31', effective_from: '2026/11/01',
    aisles: [
      { leg_id: '1268', aisle_name: 'MTS-FANS(G+3)', is_active: true,
        days: { '2026/10/29': 149.2, '2026/10/30': 152.9, '2026/10/31': 153.17 },
        average: 151.76, override: null, baseline: 151.76, warnings: [] },
      { leg_id: '1273', aisle_name: 'MTS-EL', is_active: false,
        days: { '2026/10/29': 45.4, '2026/10/30': null, '2026/10/31': 44.96 },
        average: 45.18, override: null, baseline: 45.18, warnings: ['30 Oct: no data (left out)'] },
    ],
    site_total: 196.94,
    errors: [],
  },
};

const LIGHTS: AisleLights = {
  status: 200, site_id: 198, site_name: 'Yusen', buffer_percent: 20, nl_operation_hours: null,
  aisles: [
    { aisle_id: 1, leg_id: '1273', aisle_name: 'MTS-EL', is_active: true, data_site_id: 198, buffer_percent: 20,
      groups: [{ id: 3, label: 'Tube', watt: 40, count: 10 }], supply: 'EL', hours: 24, lights: 10, connected_kw: 0.4,
      expected_daily_kwh: 9.6, max_daily_kwh: 11.52, max_hourly_kwh: 0.48 },
  ],
  totals: { lights: 10, connected_kw: 0.4, expected_daily_kwh: 9.6, max_daily_kwh: 11.52 },
};

const LIMITS = {
  status: 200, site_id: 198, site_name: 'Yusen',
  settings: { limits_sample_days: 7, high_consumption_avg_percent: 150, light_buffer_percent: 20, light_buffer_manual: false },
  aisles: [],
};

describe('BaselineSetupComponent', () => {
  let fixture: ComponentFixture<BaselineSetupComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;
  let cmp: BaselineSetupComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BaselineSetupComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(BaselineSetupComponent);
    fixture.componentRef.setInput('siteId', 198);
    cmp = fixture.componentInstance;
    cmp.sampleFrom.set('2026-10-29');
    cmp.sampleTo.set('2026-10-31');
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
    // The embedded Lights & Max Units panel loads the site's lights at once (open by default).
    http.expectOne(r => r.url === environment.alarmApiUrl + 'aisleLights/' && r.method === 'GET').flush(LIGHTS);
    // ... and the embedded Alarm limits panel.
    http.expectOne(r => r.url === environment.alarmApiUrl + 'alarmLimits/' && r.method === 'GET').flush(LIMITS);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function click(text: string) {
    const b = Array.from(el.querySelectorAll('button')).find(x => x.textContent?.includes(text));
    expect(b).withContext(text).toBeTruthy();
    b!.click();
    fixture.detectChanges();
  }

  function calculate(body: BaselineSetupResult = PREVIEW) {
    click('Calculate');
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({ site_id: 198, sample_from: '2026/10/29', sample_to: '2026/10/31', apply: false });
    req.flush(body);
    fixture.detectChanges();
  }

  it('sends nothing until Calculate, then shows the preview per aisle and day', () => {
    http.expectNone(url);
    calculate();
    expect(el.textContent).toContain('MTS-FANS(G+3)');
    expect(el.textContent).toContain('30 Oct: no data (left out)');
    expect(el.textContent).toContain('will be activated');
    expect(el.textContent).toContain('196.94');
    expect(el.textContent).toContain('applies from 2026-11-01');
  });

  it('applies with only the changed values and the site manager, after a confirmation', () => {
    calculate();
    cmp.setValue('1273', '45');
    cmp.managerName.set('Mr. Test');
    fixture.detectChanges();
    expect(el.textContent).toContain('196.76');  // site total follows the edit
    click('Set baseline…');
    expect(el.textContent).toContain('Set baseline from 2026-11-01 for 2 of 2 aisles');
    http.expectNone(url);
    click('Yes, set baseline');
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({
      site_id: 198, sample_from: '2026/10/29', sample_to: '2026/10/31', effective_from: '2026/11/01', apply: true,
      overrides: { '1273': 45 }, site_manager: { name: 'Mr. Test' },
    });
    req.flush({ ...PREVIEW, applied: true,
      result: { baselines: { '1268': 'created', '1273': 'created' }, backfill: { daily: 30, hourly: 720 }, site: {} } });
    fixture.detectChanges();
    expect(el.textContent).toContain('Baseline set from 2026/11/01: 2 aisles, 30 daily and 720 hourly readings updated.');
  });

  it('blocks Set baseline on plan errors until an override is typed', () => {
    const body = structuredClone(PREVIEW);
    body.plan.aisles[1].baseline = null;
    body.plan.aisles[1].average = null;
    body.plan.errors = ['MTS-EL (1273): no usable sample day - give an override'];
    calculate(body);
    const button = () => Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Set baseline…'))!;
    expect(button().disabled).toBeTrue();
    expect(el.textContent).toContain('give an override');
    cmp.setValue('1273', '44');
    fixture.detectChanges();
    expect(button().disabled).toBeFalse();
  });

  it('validates the dates before calling and clears the table when they change', () => {
    calculate();
    cmp.setSampleTo('2026-10-28');
    fixture.detectChanges();
    expect(el.textContent).toContain('on or before the last one');
    expect(el.textContent).not.toContain('MTS-FANS');
  });

  it('shows the server error', () => {
    click('Calculate');
    http.expectOne(url).flush({ status: 400, error: 'unknown site_id' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el.textContent).toContain("Couldn't calculate: unknown site_id");
  });
  it('sends the site operation hours, shows the hourly baseline and prefills the current hours', () => {
    cmp.setOpHours('12');
    cmp.setOpStart('08:00');
    cmp.setOpEnd('20:00');
    fixture.detectChanges();
    click('Calculate');
    const req = http.expectOne(url);
    expect(req.request.body.operation_hours).toEqual({ hours: 12, start: '08:00', end: '20:00' });
    const body = structuredClone(PREVIEW);
    body.plan.aisles[0].hours = 12;
    body.plan.aisles[1].hours = 24;
    body.plan.operation_hours = { current: { hours: null, start: null, end: null },
      new: { hours: 12, start: '08:00', end: '20:00' } };
    req.flush(body);
    fixture.detectChanges();
    expect(el.textContent).toContain('Site operation hours now: not set');
    expect(el.textContent).toContain('after Set baseline: 12 h (08:00–20:00)');
    expect(el.textContent).toContain('12.647');  // 151.76 / 12
    expect(el.textContent).toContain('÷ 24 h');  // EL aisle
    click('Set baseline…');
    expect(el.textContent).toContain('Site operation hours set to 12 h.');
  });

  it('checks the operation hours like the backend', () => {
    expect(validateHours('', '', '')).toBeNull();
    expect(validateHours('12', '20:00', '08:00')).toBeNull();  // across midnight
    expect(validateHours('25', '', '')).toContain('1 to 24');
    expect(validateHours('12', '08:00', '')).toContain('both start and end');
    expect(validateHours('10', '08:00', '20:00')).toContain('is 12 h, not 10 h');
    cmp.setOpHours('30');
    fixture.detectChanges();
    const calc = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Calculate'))!;
    expect(calc.disabled).toBeTrue();
  });

  it('prefills the fields with the site\'s current hours', () => {
    const body = structuredClone(PREVIEW);
    body.plan.operation_hours = { current: { hours: 10, start: '09:00', end: '19:00' }, new: null };
    calculate(body);
    expect(cmp.opHours()).toBe('10');
    expect(el.textContent).toContain('Site operation hours now: 10 h (09:00–19:00)');
  });
  it('shows where a merged aisle\'s data is and the plan notes', () => {
    const body = structuredClone(PREVIEW);
    body.plan.aisles[0].data_site_id = 195;
    body.plan.aisles[0].data_site_name = 'Yusen Vizag';
    body.plan.notes = ['MTS-FANS(G+3): shown under this site, data on site 195 (Yusen Vizag); baselines are saved there'];
    calculate(body);
    expect(el.textContent).toContain('data on site 195 (Yusen Vizag)');
    expect(el.textContent).toContain('baselines are saved there');
  });

  it('asks the lights per aisle and sends them with Set baseline (2026-12-02)', () => {
    const body = structuredClone(PREVIEW);
    body.plan.aisles[1].hours = 24;
    body.plan.aisles[1].lights = { groups: [], changed: false, lights: 0, connected_kw: 0,
                                   expected_daily_kwh: null, max_daily_kwh: null, max_hourly_kwh: null };
    body.plan.light_buffer_percent = { current: 20, new: null };
    calculate(body);
    expect(cmp.bufferPct()).toBe('20');
    expect(el.textContent).toContain('Not entered');

    cmp.editLights(cmp.plan()!.aisles[1]);
    fixture.detectChanges();
    expect(cmp.canApply()).toBeFalse();            // finish the editor first
    cmp.setLightGroup(0, 'count', '10');
    cmp.setLightGroup(0, 'watt', '100');
    cmp.setLightGroup(0, 'label', 'Highbay ');
    expect(cmp.lightEditKw()).toBeCloseTo(1, 3);
    cmp.doneLights();
    cmp.bufferPct.set('30');
    fixture.detectChanges();
    // 1 kW x 24 h x 1.3 = 31.2 kWh/day; the EL baseline 45.18 is above it.
    expect(cmp.maxUnits(cmp.plan()!.aisles[1])).toBeCloseTo(31.2, 3);
    expect(el.textContent).toContain('10 × 100 W Highbay');
    expect(el.textContent).toContain('baseline is above the max the lights allow');

    click('Set baseline…');
    expect(el.textContent).toContain('Lights saved for 1 aisle(s).');
    click('Yes, set baseline');
    const req = http.expectOne(url);
    expect(req.request.body.lights).toEqual({ '1273': [{ label: 'Highbay', watt: 100, count: 10 }] });
    expect(req.request.body.light_buffer_percent).toBe(30);
    req.flush({ ...body, applied: true, result: { baselines: {}, backfill: { daily: 0, hourly: 0 }, site: {} } });
    expect(cmp.lightDrafts()).toEqual({});
  });

  it('checks the light groups and the buffer before sending', () => {
    calculate();
    cmp.editLights(cmp.plan()!.aisles[0]);
    cmp.setLightGroup(0, 'watt', '0');
    expect(cmp.lightEditError()).toContain('watt');
    cmp.doneLights();
    expect(cmp.editingLights()).toBe('1268');        // not accepted
    cmp.cancelLights();
    cmp.bufferPct.set('12.5');
    expect(cmp.bufferError()).toContain('whole number');
    expect(cmp.canApply()).toBeFalse();
  });

  it('shows the Lights & Max Units panel inside the Automatic baseline and keeps the table in step', () => {
    expect(el.textContent).toContain('Lights & Max Units');
    expect(el.textContent).toContain('10 × 40 W Tube');
    calculate();
    // A save in the embedded panel updates the table's lights without a new Calculate.
    cmp.lightsSaved({ ...LIGHTS, buffer_percent: 25 });
    fixture.detectChanges();
    const elAisle = cmp.plan()!.aisles.find(a => a.leg_id === '1273')!;
    expect(cmp.lightGroups(elAisle)).toEqual([{ label: 'Tube', watt: 40, count: 10 }]);
    expect(cmp.plan()!.light_buffer_percent!.current).toBe(25);
    click('Hide Lights');
    expect(el.querySelector('app-aisle-lights')).toBeNull();
  });

  it('baselines only the ticked aisles and sends visibility and live date (2026-12-02)', () => {
    const body = structuredClone(PREVIEW);
    body.plan.site_settings = { current: { is_live: false, is_visible: false, live_date: null },
                                new: { is_visible: null, live_date: null } };
    body.plan.errors = ['MTS-EL (1273): no usable sample day - give an override'];
    body.plan.aisles[1].baseline = null;
    body.plan.aisles[1].average = null;
    calculate(body);
    expect(cmp.canApply()).toBeFalse();                 // MTS-EL needs an override ...
    cmp.toggleInclude(cmp.plan()!.aisles[1]);           // ... unless it is left out
    cmp.setValue('1273', '50');                         // a value for a left-out aisle is not sent
    cmp.visible.set(true);
    cmp.liveDate.set('2026-11-02');
    fixture.detectChanges();
    expect(cmp.canApply()).toBeTrue();
    expect(el.textContent).toContain('Site total (1 of 2 aisles)');
    expect(el.textContent).toContain('left out');
    click('Set baseline…');
    expect(el.textContent).toContain('for 1 of 2 aisles');
    click('Yes, set baseline');
    const req = http.expectOne(url);
    expect(req.request.body.legs).toEqual(['1268']);
    expect(req.request.body.overrides).toBeUndefined();
    expect(req.request.body.site_visible).toBeTrue();
    expect(req.request.body.live_date).toBe('2026/11/02');
    req.flush({ ...body, applied: true, result: { baselines: {}, backfill: { daily: 0, hourly: 0 }, site: {} } });
  });

  it('cannot set a baseline with every aisle left out', () => {
    calculate();
    cmp.includeAll(false);
    expect(cmp.includedCount()).toBe(0);
    expect(cmp.canApply()).toBeFalse();
    cmp.includeAll(true);
    expect(cmp.canApply()).toBeTrue();
  });
});
