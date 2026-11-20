import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from 'src/environments/environment';

import { AlarmSettingsComponent } from './alarm-settings.component';
import { AlarmSettingRow } from './alarm-api.service';

const URL = environment.alarmApiUrl + 'alarmSettings/';

function row(alarm_type: number, alarm_name: string, group: AlarmSettingRow['group'], unit: string | null,
             change: Partial<AlarmSettingRow> = {}): AlarmSettingRow {
  return { alarm_type, alarm_name, group, unit, raised: true, mode: 'default', threshold: null,
           email_software: true, email_ground: true, repeat_tolerance_percent: null, ...change };
}

describe('AlarmSettingsComponent', () => {
  let fixture: ComponentFixture<AlarmSettingsComponent>;
  let component: AlarmSettingsComponent;
  let http: HttpTestingController;
  const rows = [
    row(7, 'High Consumption', 'Consumption', 'kWh / day'),
    row(17, 'Consumption Spike', 'Consumption', null),
    row(16, 'Gateway Service / Modbus Issue', 'Gateway', 'hours', { mode: 'off' }),
    row(3, 'DG Overtime', 'Power', null, { raised: false }),
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AlarmSettingsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(AlarmSettingsComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('siteId', 114);
    fixture.detectChanges();
    const req = http.expectOne(r => r.url === URL && r.params.get('site_id') === '114');
    expect(req.request.method).toBe('GET');
    req.flush({ status: 200, site_id: 114, site_name: 'Site', data: rows });
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('groups the types and counts the changed ones', () => {
    expect(component.groups().map(g => g.name)).toEqual(['Consumption', 'Gateway', 'Power']);
    expect(component.changedCount()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('not raised yet');
  });

  it('needs a threshold for Manual, then saves it', () => {
    component.edit(7, { mode: 'manual' });
    const draft = () => component.rows().find(r => r.alarm_type === 7)!;
    expect(component.invalid(draft())).toContain('threshold');

    component.setThreshold(7, '250');
    expect(component.invalid(draft())).toBeNull();
    component.save(draft());
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(jasmine.objectContaining({ site_id: 114, alarm_type: 7, mode: 'manual', threshold: 250 }));
    req.flush({ status: 200, site_id: 114, site_name: 'Site',
                data: [row(7, 'High Consumption', 'Consumption', 'kWh / day', { mode: 'manual', threshold: 250 })] });
    expect(draft().saved.mode).toBe('manual');
    expect(component.dirty(draft())).toBeFalse();
    expect(draft().message).toBe('Saved.');
  });

  it('refuses Manual on a type without a threshold and shows server errors', () => {
    component.edit(17, { mode: 'manual' });
    expect(component.invalid(component.rows().find(r => r.alarm_type === 17)!)).toContain('no manual threshold');

    component.edit(16, { mode: 'auto' });
    component.save(component.rows().find(r => r.alarm_type === 16)!);
    http.expectOne(URL).flush({ status: 400, msg: 'Nope.' }, { status: 400, statusText: 'Bad Request' });
    const gw = component.rows().find(r => r.alarm_type === 16)!;
    expect(gw.error).toBeTrue();
    expect(gw.message).toBe('Nope.');

    component.reset(gw);
    expect(component.rows().find(r => r.alarm_type === 16)!.mode).toBe('off');
  });
});
