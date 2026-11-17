import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';

import { BaselineSetupComponent } from './baseline-setup.component';
import { BaselineSetupResult } from './baseline-setup.service';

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
    expect(el.textContent).toContain('Set baseline from 2026-11-01 for 2 aisles');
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
});
