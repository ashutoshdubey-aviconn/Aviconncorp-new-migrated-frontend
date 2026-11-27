import { TestBed } from '@angular/core/testing';
import { MatTableDataSource } from '@angular/material/table';
import { provideHttpClient } from '@angular/common/http';
import { AlarmData, SuperAdminComponent } from './super-admin.component';

/** Active Alarms: Alarm -> Customer -> Site dropdowns on the Super Admin Home (2026-11-27). */
describe('SuperAdmin alarm dropdowns', () => {
  const row = (alarmName: string, custName: string, siteName: string): AlarmData => ({
    custName, siteName, alarmName, issue: '', location: '', occurrences: 1, alarmDate: '',
    lastSeen: '', openFor: '', openDays: 0, alarmPriority: 'High',
  });
  let c: SuperAdminComponent;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    c = TestBed.runInInjectionContext(() => new SuperAdminComponent(null as any, null as any, null as any, null as any));
    c.alarmDataSource = new MatTableDataSource([
      row('Gateway Disconnected', 'Zepto', 'Zepto A'),
      row('Gateway Disconnected', 'Myntra', 'Myntra B'),
      row('Gateway Disconnected', 'Myntra', 'Myntra C'),
      row('Gateway Overheat', 'Myntra', 'Myntra B'),
    ]);
    c.alarmDataSource.filterPredicate = (c as any).alarmFilterPredicate;
    c.clearAlarmPicks();
  });

  afterEach(() => sessionStorage.clear());

  it('lists every alarm with its count and all rows at first', () => {
    expect(c.alarmOptions).toEqual([{ name: 'Gateway Disconnected', count: 3 }, { name: 'Gateway Overheat', count: 1 }]);
    expect(c.alarmDataSource.filteredData.length).toBe(4);
  });

  it('narrows customers and sites to the chosen alarm and customer', () => {
    c.pickAlarm('alarm', 'Gateway Disconnected');
    expect(c.customerOptions).toEqual([{ name: 'Myntra', count: 2 }, { name: 'Zepto', count: 1 }]);
    c.pickAlarm('customer', 'Myntra');
    expect(c.siteOptions.map(o => o.name)).toEqual(['Myntra B', 'Myntra C']);
    expect(c.alarmDataSource.filteredData.length).toBe(2);
    c.pickAlarm('site', 'Myntra C');
    expect(c.alarmDataSource.filteredData.map(r => r.siteName)).toEqual(['Myntra C']);
  });

  it('changing the alarm resets customer and site; search works with the choices; Clear shows all', () => {
    c.pickAlarm('customer', 'Myntra');
    c.pickAlarm('alarm', 'Gateway Overheat');
    expect(c.customerPick).toBe('');
    c.pickAlarm('customer', 'Myntra');
    c.applyAlarmFilter('zepto');
    expect(c.alarmDataSource.filteredData.length).toBe(0);
    c.clearAlarmPicks();
    expect(c.alarmDataSource.filter).toBe('');
    expect(c.alarmDataSource.filteredData.length).toBe(4);
  });

  it('keeps the choices for the tab', () => {
    c.pickAlarm('alarm', 'Gateway Overheat');
    const saved = JSON.parse(sessionStorage.getItem('tableState:homeAlarms')!);
    expect(saved.state.extra.alarm).toBe('Gateway Overheat');
  });
});
