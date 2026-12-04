import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';

import { ConsumptionSpikeSpreadComponent, warningParts } from './consumption-spike-spread.component';
import { ConsumptionSpikeSpreadResult } from './alarm-api.service';

const api = environment.alarmApiUrl;

// Site 114, F1-Outward&Hub area, 16 Nov: 43.60 kWh at 09:00 after 37 missing hours.
const PREVIEW: ConsumptionSpikeSpreadResult = {
  status: 200,
  applied: false,
  spike_hours: [
    {
      leg_id: '692', aisle_name: 'F1-Outward&Hub area', spike_at: '2026/11/16 09:00', kwh: 43.6,
      gap_from: '2026/11/14 20:00', gap_to: '2026/11/16 08:00', missing_hours: 37, share_kwh: 1.147,
      normal_hour_kwh: 1.2, warnings: [],
      days: [
        { day: '2026/11/14', before: 24, after: 28.59 },
        { day: '2026/11/15', before: 0, after: 27.54 },
        { day: '2026/11/16', before: 54.4, after: 22.27 },
      ],
    },
    {
      leg_id: '700', aisle_name: 'F2-Jump', spike_at: '2026/11/16 09:00', kwh: 3000, gap_from: '2026/11/15 09:00',
      gap_to: '2026/11/16 08:00', missing_hours: 24, share_kwh: 120, normal_hour_kwh: 1.2,
      warnings: ['share is still 100 x the normal hour: probably more than a spike hour (meter jump?)'], days: [],
    },
  ],
  not_spreadable: [
    { leg_id: '701', aisle_name: 'F3', at: '2026/11/16 09:00', kwh: 31.17, normal_hour_kwh: 0.9,
      reason: "no reading in the 7 days before it: the gap's start is unknown" },
  ],
  applied_spreads: [],
};

describe('ConsumptionSpikeSpreadComponent', () => {
  let fixture: ComponentFixture<ConsumptionSpikeSpreadComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConsumptionSpikeSpreadComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(ConsumptionSpikeSpreadComponent);
    fixture.componentRef.setInput('siteId', 114);
    fixture.componentRef.setInput('initialDay', '2026-11-16');
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function flushPreview(body: ConsumptionSpikeSpreadResult = PREVIEW) {
    const req = http.expectOne(r => r.url === api + 'consumptionSpikeSpread/' && !r.body.apply && !r.body.undo);
    expect(req.request.body).toEqual({ site_id: 114, day: '2026/11/16', apply: false });
    req.flush(body);
    fixture.detectChanges();
  }

  function click(text: string) {
    const button = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes(text));
    expect(button).withContext(text).toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  it('previews spike hours, ticks those without a warning, lists the ones that cannot be spread', () => {
    flushPreview();
    expect(el.textContent).toContain('F1-Outward&Hub area');
    expect(el.textContent).toContain('14 Nov 20:00 → 16 Nov 08:00');
    expect(el.textContent).toContain('15 Nov: 0.00 → 27.54');
    expect(el.textContent).toContain('meter jump?');
    expect(el.textContent).toContain("the gap's start is unknown");
    const boxes = Array.from(el.querySelectorAll<HTMLInputElement>('tbody input[type=checkbox]'));
    expect(boxes.map(b => b.checked)).toEqual([true, false]);
    expect(el.textContent).toContain('Spread 1 spike hour(s)');
  });

  it('asks before spreading, sends only the ticked aisles and shows the result', () => {
    flushPreview();
    click('Spread 1 spike hour(s)');
    expect(el.textContent).toContain('recompute their day totals?');
    http.expectNone(api + 'consumptionSpikeSpread/');  // nothing sent before the confirmation
    click('Yes, spread');
    const req = http.expectOne(r => r.body.apply === true);
    expect(req.request.body).toEqual({ site_id: 114, day: '2026/11/16', apply: true, legs: ['692'] });
    req.flush({ ...PREVIEW, applied: true, spreads: [{ id: 12, leg_id: '692', spike_at: '2026/11/16 09:00', hours: 38, share_kwh: 1.147 }] });
    fixture.detectChanges();
    flushPreview({
      ...PREVIEW, spike_hours: [], not_spreadable: [],
      applied_spreads: [{ id: 12, leg_id: '692', aisle_name: 'F1-Outward&Hub area', spike_at: '2026/11/16 09:00',
        original_kwh: 43.6, gap_from: '2026/11/14 20:00', hours: 38, share_kwh: 1.147, applied_by: 'AVCadmin',
        applied_at: '2026/11/17 12:00' }],
    });
    expect(el.textContent).toContain('Spread 1 spike hour(s) over 38 hours');
    expect(el.textContent).toContain('Spread on this day (1)');
    expect(el.textContent).toContain('No spike hour to spread');
  });

  it('undoes a spread after a confirmation', () => {
    flushPreview({
      ...PREVIEW, spike_hours: [],
      applied_spreads: [{ id: 12, leg_id: '692', aisle_name: 'F1-Outward&Hub area', spike_at: '2026/11/16 09:00',
        original_kwh: 43.6, gap_from: '2026/11/14 20:00', hours: 38, share_kwh: 1.147, applied_by: 'AVCadmin',
        applied_at: '2026/11/17 12:00' }],
    });
    click('Undo');
    click('Yes, undo');
    http.expectOne(r => r.body.undo === 12).flush({ status: 200, undone: 12, hours_reverted: 37, estimated_hours_removed: 37 });
    fixture.detectChanges();
    flushPreview();
    expect(el.textContent).toContain('back to 43.6 kWh (37 gap hours put back)');
  });

  it('shows manual / automatic, the 5-day undo, waiting spike hours and manual-required ones', () => {
    const spread = { id: 12, leg_id: '692', aisle_name: 'F1-Outward&Hub area', spike_at: '2026/11/16 09:00',
      original_kwh: 43.6, gap_from: '2026/11/14 20:00', hours: 38, share_kwh: 1.147, applied_by: 'automatic',
      applied_at: '2026/11/16 22:00', mode: 'automatic' as const, can_undo: true, undo_until: '2026/11/21 22:00' };
    flushPreview({
      ...PREVIEW,
      spike_hours: [{ ...PREVIEW.spike_hours[1], manual_required: true }],
      waiting: [{ leg_id: '703', aisle_name: 'F4', at: '2026/11/16 09:00', kwh: 20, missing_hours: 12,
        reason: 'the aisle is not synced yet (missing)' }],
      applied_spreads: [spread, { ...spread, id: 13, aisle_name: 'Old', mode: 'manual', applied_by: 'AVCadmin', can_undo: false }],
    });
    const text = el.textContent ?? '';
    expect(text).toContain('Manual spread required');
    expect(text).toContain('Waiting for sync / recovery (1)');
    expect(text).toContain('the aisle is not synced yet (missing)');
    expect(text).toContain('Automatic');
    expect(text).toContain('Manual · AVCadmin');
    expect(text).toContain('until 21 Nov 22:00');
    expect(text).toContain('closed (5 days passed)');
    expect(Array.from(el.querySelectorAll('button')).filter(b => b.textContent?.trim() === 'Undo').length).toBe(1);
  });

  it('loads the spread history with the hours of each spread', () => {
    flushPreview();
    click('History');
    const req = http.expectOne(r => r.body.history === true);
    expect(req.request.body.site_id).toBe(114);
    req.flush({ status: 200, site_id: 114, from: '2026/10/21', to: '2026/11/20', count: 1, spreads: [{
      id: 12, leg_id: '692', aisle_name: 'F1-Outward&Hub area', spike_at: '2026/11/16 09:00', original_kwh: 43.6,
      gap_from: '2026/11/14 20:00', hours: 2, share_kwh: 21.8, applied_by: 'AVCadmin', applied_at: '2026/11/17 12:00',
      mode: 'manual', can_undo: false, undone_at: null,
      hours_detail: [{ at: '2026-11-16T08:00:00', kind: 'no_data', before: 0, after: 21.8 },
                     { at: '2026-11-16T09:00:00', kind: 'spike_hour', before: 43.6, after: 21.8 }] }] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Spread history');
    click('2');
    expect(el.textContent).toContain('16 Nov 08:00: 0.00 → 21.800');
    expect(el.textContent).toContain('16 Nov 09:00: 43.60 → 21.800');
  });

  it('shows the server error', () => {
    flushPreview();
    click('Spread 1 spike hour(s)');
    click('Yes, spread');
    http.expectOne(r => r.body.apply === true).flush(
      { status: 400, error: 'spike hour changed since the preview' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el.textContent).toContain('Not spread: spike hour changed since the preview');
  });
});

describe('warningParts', () => {
  it('marks the after-spread value red and the normal value green', () => {
    const share = warningParts('share 5.22 kWh is still more than 3 x the normal hour (0.44): probably more than a spike hour (meter jump?)');
    expect(share.filter(p => p.kind).map(p => [p.text, p.kind])).toEqual([['5.22 kWh', 'after'], ['0.44', 'normal']]);
    const day = warningParts("a spread day would be 125.3 kWh, the aisle's daily average is 11.0 kWh: manual spread required");
    expect(day.filter(p => p.kind).map(p => [p.text, p.kind])).toEqual([['125.3 kWh', 'after'], ['11.0 kWh', 'normal']]);
    expect(day.map(p => p.text).join('')).toBe("a spread day would be 125.3 kWh, the aisle's daily average is 11.0 kWh: manual spread required");
    expect(warningParts('no daily average before the gap to compare with: manual spread required').every(p => !p.kind)).toBeTrue();
  });
});
