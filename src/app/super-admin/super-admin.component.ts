import { DataService } from './../services/data.service';

import { DataTableItem } from './data-table-datasource';
import { changePassword } from './../models/changepassword';
import { DashboardDataService } from './../services/dashboard-data.service';
import { LoginComponent } from './../login/login.component';

import { UserService } from './../services/user.service';
import { AfterViewInit, Component, OnInit, ViewChild, ViewChildren, QueryList, inject } from '@angular/core';
import { AlarmApiService, apiDate } from '../alarm/alarm-api.service';
import { GatewayStatusComponent } from '../alarm/gateway-status.component';

// import { MatPaginator, MatSort, MatTableDataSource, MatTable } from '@angular/material';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { SHARED_MAT_MODULES } from '../shared/material-imports';

import { UntypedFormControl } from '@angular/forms';
import { Observable } from 'rxjs';
import { Router } from '@angular/router';

//--------------------new---------------------------------
import { MatTableDataSource, MatTable } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { applyTableState, loadTableState, saveTableState } from '../shared/table-state';
import { MatSort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
//----------------------------------------------------------


export interface UserData {
  custId: string;
  custUserName: string;
  totalWH: string;
  liveWH: string;
  WHavgsaving: string;
  maxsaving: string;
  minsaving: string;

}

export interface AlarmData {
  custName: string;
  siteName: string;
  alarmName: string;
  issue: string;
  /** Aisle group, power source or gateway the alarm was raised on. */
  location: string;
  occurrences: number;
  /** First seen (ISO). */
  alarmDate: string;
  lastSeen: string;
  /** How long the issue has been open ("2 days 5 h"); openDays sorts the column. */
  openFor: string;
  openDays: number;
  alarmPriority: string;
}

/** Fallback when the API sends only the numeric Alarm_priority. */
const PRIORITY_LABELS: Record<number, string> = { 0: 'Low', 1: 'Medium', 2: 'High' };

@Component({
    selector: 'app-super-admin',
    templateUrl: './super-admin.component.html',
    styleUrls: ['./super-admin.component.css'],
    standalone: true,
    imports: [
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatFormFieldModule,
    MatInputModule,
    GatewayStatusComponent,
    ...SHARED_MAT_MODULES
]
})

export class SuperAdminComponent {
  dataSource: MatTableDataSource<UserData>;
  customerDisplayedColumns: string[] = ['custId', 'custUserName', 'totalWH', 'liveWH', 'WHavgsaving', 'maxsaving', 'minsaving'];
  alarmDataSource: MatTableDataSource<AlarmData>;
  alarmsColumns: string[] = ['custName', 'siteName', 'alarmName', 'location', 'occurrences', 'alarmDate', 'lastSeen', 'openDays', 'alarmPriority'];
  alarmsLoaded = false;
  private readonly alarmApi = inject(AlarmApiService);

  /* Where the alarm and customer tables were left (page, rows per page, search, sort),
   * kept for the tab, so coming back from a customer opens them there (2026-11-26). */
  alarmFilter = '';
  customerFilter = '';

  /* Alarm -> Customer -> Site dropdowns (2026-11-27). Each list only offers what is left
   * after the choices to its left, with the number of active alarms for each option. */
  alarmPick = '';
  customerPick = '';
  sitePick = '';
  alarmOptions: { name: string; count: number }[] = [];
  customerOptions: { name: string; count: number }[] = [];
  siteOptions: { name: string; count: number }[] = [];

  saveAlarmTable() {
    saveTableState('homeAlarms', this.paginator.toArray()[0], this.sort.toArray()[0], this.alarmFilter, '',
                   { alarm: this.alarmPick, customer: this.customerPick, site: this.sitePick });
  }

  private static countBy(rows: AlarmData[], key: (r: AlarmData) => string) {
    const counts = new Map<string, number>();
    rows.forEach(r => counts.set(key(r), (counts.get(key(r)) ?? 0) + 1));
    return [...counts].map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Rebuilds the three option lists; a choice that no longer exists falls back to All. */
  private refreshAlarmOptions() {
    const rows = this.alarmDataSource?.data ?? [];
    this.alarmOptions = SuperAdminComponent.countBy(rows, r => r.alarmName);
    if (!this.alarmOptions.some(o => o.name === this.alarmPick)) { this.alarmPick = ''; }
    const byAlarm = rows.filter(r => !this.alarmPick || r.alarmName === this.alarmPick);
    this.customerOptions = SuperAdminComponent.countBy(byAlarm, r => r.custName);
    if (!this.customerOptions.some(o => o.name === this.customerPick)) { this.customerPick = ''; }
    const byCustomer = byAlarm.filter(r => !this.customerPick || r.custName === this.customerPick);
    this.siteOptions = SuperAdminComponent.countBy(byCustomer, r => r.siteName);
    if (!this.siteOptions.some(o => o.name === this.sitePick)) { this.sitePick = ''; }
  }

  pickAlarm(level: 'alarm' | 'customer' | 'site', value: string) {
    if (level === 'alarm') { this.alarmPick = value; this.customerPick = ''; this.sitePick = ''; }
    if (level === 'customer') { this.customerPick = value; this.sitePick = ''; }
    if (level === 'site') { this.sitePick = value; }
    this.refreshAlarmOptions();
    this.runAlarmFilter();
  }

  clearAlarmPicks() {
    this.alarmPick = this.customerPick = this.sitePick = '';
    this.alarmFilter = '';
    this.refreshAlarmOptions();
    this.runAlarmFilter();
  }

  get alarmPicksActive(): boolean {
    return !!(this.alarmPick || this.customerPick || this.sitePick || this.alarmFilter);
  }

  /** The data source filters only on a non-empty string, so the search text and the three
   * choices travel together as JSON and alarmFilterPredicate unpacks them. */
  private runAlarmFilter() {
    if (!this.alarmDataSource) { return; }
    const active = this.alarmPicksActive;
    this.alarmDataSource.filter = active
      ? JSON.stringify({ t: this.alarmFilter, a: this.alarmPick, c: this.customerPick, s: this.sitePick })
      : '';
    this.paginator.toArray()[0]?.firstPage();
    this.saveAlarmTable();
  }

  private alarmFilterPredicate = (row: AlarmData, filter: string): boolean => {
    const f = JSON.parse(filter) as { t: string; a: string; c: string; s: string };
    if (f.a && row.alarmName !== f.a) { return false; }
    if (f.c && row.custName !== f.c) { return false; }
    if (f.s && row.siteName !== f.s) { return false; }
    if (!f.t) { return true; }
    return [row.custName, row.siteName, row.alarmName, row.issue, row.location, row.alarmPriority]
      .join(' ').toLowerCase().includes(f.t);
  };

  saveCustomerTable() {
    saveTableState('homeCustomers', this.paginator.toArray()[1], this.sort.toArray()[1], this.customerFilter);
  }

  applyAlarmFilter(value: string) {
    this.alarmFilter = value.trim().toLowerCase();
    this.runAlarmFilter();
  }
  // @ViewChild(MatPaginator) paginator: MatPaginator;
  // @ViewChild(MatSort) sort: MatSort;
  @ViewChildren(MatPaginator) paginator = new QueryList<MatPaginator>();
  @ViewChildren(MatSort) sort = new QueryList<MatSort>();
  @ViewChild(MatTable, { static: true }) table: MatTable<DataTableItem>;
  // snapshot variable defined here
  alarms: any;
  energySaved: any;
  energyConsumed: any;
  percentageSaved: any;


  applySelectFilter(event) {
  }
  selected = '0';
  selected_task = '0';
  date = new UntypedFormControl(new Date());
  /** The snapshot tiles cover the current month (server default when no dates are sent). */
  periodStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  serializedDate = new UntypedFormControl((new Date()).toISOString());

  applyFilter(filterValue: string) {
    this.customerFilter = filterValue.trim().toLowerCase();
    this.dataSource.filter = this.customerFilter;
    this.paginator.toArray()[1]?.firstPage();
    this.saveCustomerTable();
  }


  isCollapsed: boolean = true;
  color = 'primary';
  mode = 'determinate';
  value = 50;
  oldpwd: string;
  token = localStorage.getItem('token');
  chngpwd;
  isShown: boolean = false;
  userInfo: object[];
  customerInfo: object[];
  totalLoad: any;
  r_volt: any;
  y_volt: any;
  b_volt: any;
  r_current: any;
  y_current: any;
  b_current: any;
  supply_source: any;
  isCustomer: boolean = false;
  isShownDiv: boolean = false;
  constructor(private dashData: DashboardDataService, private router: Router, private UserService: UserService, private dataService: DataService) {
  }

  ngOnInit() {
    let userObj = JSON.parse(localStorage.getItem("account"));
    let userId = userObj['id']
    let data = { "user_id": userId }
    // Snapshot tiles come from the alarm server, so the alarm count matches the alarm list.
    this.alarmApi.superAdminSnapshot(userId).subscribe({
      next: response => {
        this.alarms = response.alarms;
        this.energyConsumed = response.total_unit_consumed;
        this.energySaved = response.total_energy_saved;
        this.percentageSaved = response.total_saved_percentage;
      },
      error: error => {
        // If backend is unreachable, populate with lightweight fallback so UI renders
        console.error('SuperAdmin snapshot API failed', error);
        this.alarms = 0;
        this.energyConsumed = 0;
        this.energySaved = 0;
        this.percentageSaved = 0;
      }
    });
    // Active issues of every live site, grouped by customer (alarmTypeApi/)
    this.alarmApi.allAlarmsByCustomer().subscribe({
      next: groups => {
        const rows: AlarmData[] = groups.flatMap(g => g.alarm_list
          .filter(a => a && typeof a === 'object')
          .map(a => ({
            custName: g.customer_name,
            siteName: a.site_id__site_name,
            alarmName: a.alarm,
            issue: a.issue ?? '',
            location: a.aisle_group_name || a.power_source || a.home_gateway_id || '',
            occurrences: a.occurrences ?? 0,
            alarmDate: apiDate(a.created_time) ?? '',
            lastSeen: apiDate(a.last_seen) ?? '',
            openFor: a.open_for ?? '',
            openDays: a.open_days ?? 0,
            alarmPriority: a.priority || PRIORITY_LABELS[a.Alarm_priority] || 'High',
          })));
        this.alarmDataSource = new MatTableDataSource(rows);
        this.alarmDataSource.filterPredicate = this.alarmFilterPredicate;
        const savedAlarms = loadTableState('homeAlarms');
        if (savedAlarms) {
          this.alarmFilter = savedAlarms.filter;
          const picks = (savedAlarms.extra ?? {}) as Record<string, string>;
          this.alarmPick = picks['alarm'] ?? '';
          this.customerPick = picks['customer'] ?? '';
          this.sitePick = picks['site'] ?? '';
        }
        this.refreshAlarmOptions();
        if (this.alarmPicksActive) {
          this.alarmDataSource.filter = JSON.stringify(
            { t: this.alarmFilter, a: this.alarmPick, c: this.customerPick, s: this.sitePick });
        }
        if (savedAlarms) {
          applyTableState(savedAlarms, this.paginator.toArray()[0], this.sort.toArray()[0]);
        }
        this.alarmDataSource.paginator = this.paginator.toArray()[0];
        this.alarmDataSource.sort = this.sort.toArray()[0];
        this.alarmsLoaded = true;
      },
      error: error => {
        console.error('SuperAdmin alarm table API failed', error);
        // show an empty table instead of leaving UI broken
        this.alarmDataSource = new MatTableDataSource([]);
        this.alarmsLoaded = true;
      }
    });

    // calling all customer api
    this.UserService.getAllCustomersOnSuperAdmin(data).subscribe(
      response => {
        let customerData = []
        for (let i = 0; i <= response['data'].length - 1; i++) {
          let cust = response['data'][i]
          customerData.push({
            "custId": cust['customer_id'],
            "custUserName": cust["customer_name"],
            "totalWH": cust["total_WH"],
            "liveWH": cust["live_Wh"],
            "WHavgsaving": cust["avg_saving"],
            "maxsaving": cust["max_saving"],
            "minsaving": cust["min_saving"]
          })
        }
        this.dataSource = new MatTableDataSource(customerData);
        const savedCustomers = loadTableState('homeCustomers');
        if (savedCustomers) {
          this.customerFilter = savedCustomers.filter;
          this.dataSource.filter = savedCustomers.filter;
          applyTableState(savedCustomers, this.paginator.toArray()[1], this.sort.toArray()[1]);
        }
        this.dataSource.paginator = this.paginator.toArray()[1];
        this.dataSource.sort = this.sort.toArray()[1];
      },
      error => {
        console.error('SuperAdmin customers API failed', error);
        // Provide a minimal fallback customer so the table renders for dev
        const fallback = [{ custId: '0', custUserName: 'No backend', totalWH: '0', liveWH: '0', WHavgsaving: '0', maxsaving: '0', minsaving: '0' }];
        this.dataSource = new MatTableDataSource(fallback);
      }
    )
  }

  openCustDashboard(row: any): void {
    console.log("dskdnqkwkd: ", row)
    let custId = row.custId
    this.dataService.changeMessage("customer");
    localStorage.setItem('id', custId);
  }
}
