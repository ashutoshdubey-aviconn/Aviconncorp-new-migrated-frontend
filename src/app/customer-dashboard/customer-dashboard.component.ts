import { Router } from '@angular/router';
import { CustomerDetailsModel } from './../models/user';

import { UserService } from './../services/user.service';
import { DataService } from './../services/data.service';
import { Component, OnInit, ViewChild, inject } from '@angular/core';
import { AlarmApiService, CustomerSiteAlarms } from '../alarm/alarm-api.service';

import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { HighchartsStandaloneComponent } from '../highcharts/highcharts-standalone.component';
import { SHARED_MAT_MODULES } from '../shared/material-imports';
import { MatTableDataSource } from '@angular/material/table';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { from } from 'rxjs';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
@Component({
  selector: 'app-customer-dashboard',
  templateUrl: './customer-dashboard.component.html',
  styleUrls: ['./customer-dashboard.component.css'],
  standalone: true,
  imports: [
    ...SHARED_MAT_MODULES,
    HighchartsStandaloneComponent,
  ]
})

export class CustomerDashboardComponent {
  dataSource: MatTableDataSource<UserData>; //mandeep
  tableData: any;
  data: any;
  myObj = JSON.parse(localStorage.getItem("account"));
  user_id = this.myObj["id"];
  user_type = this.myObj["UserType"];
  site_dash = false;
  customer_home = false;
  super_admin_home = false;
  customer_name = false;
  isShown: boolean = false;
  showAlarm;
  data1;
  lineChartOptions: any;
  siteId;
  dataSource1
  Custalarms;
  CustenergyConsumed;
  CustsavedEnergy;
  CustpercentageSaved;
  CustcarbonSaved;
  is_carbon_emission_visible = false;
  customerDetails = new CustomerDetailsModel();
  Highcharts = Highcharts;

  constructor(private dataService: DataService, private userService: UserService, private router: Router) {


  }


  ngAfterViewInit() {
  }

  ngOnInit() {
    this.getCustomerDetails();
    this.getCustomerSiteLists();
    this.getAlarmGraph();
    this.getCustAllSiteSnapshot();
    this.getCustomerAlarms();  // fills the Alarms tile (and the table it opens)
    //here is implementation of breadceumb...
    if (this.user_type == '1') {
      this.super_admin_home = true
      this.customer_home = false
      this.customer_name = true
    }
    else if (this.user_type == '4' || this.user_type == '5') {
      this.super_admin_home = false
      this.customer_home = true
    }

  }


  displayedColumns = ['siteid', 'sitename', 'sitetype', 'siteaddr', 'sitemanager', 'contact'];
  displayedColumns1 = ['siteid', 'site_name', 'gateway_alarms', 'consumption_alarms', 'power_alarms', 'totalalarms'];
  private readonly alarmApi = inject(AlarmApiService);

  // Each table has its own paginator / sort: the alarm table (shown on the
  // Alarms tile) used to take the site table's, hiding sites after the first page.
  @ViewChild('sitePaginator') paginator: MatPaginator;
  @ViewChild('siteSort') sort: MatSort;
  private alarmPaginatorRef?: MatPaginator;
  private alarmSortRef?: MatSort;
  @ViewChild('alarmPaginator') set alarmPaginator(p: MatPaginator | undefined) {
    this.alarmPaginatorRef = p;
    if (p && this.dataSource1) this.dataSource1.paginator = p;
  }
  @ViewChild('alarmSort') set alarmSort(s: MatSort | undefined) {
    this.alarmSortRef = s;
    if (s && this.dataSource1) this.dataSource1.sort = s;
  }

  /*
   * Site table state (page, rows per page, search, sort) per customer, kept for the
   * browser tab, so coming back from a site opens the same page of the table
   * (before it always started on page 1). Added 2026-11-26.
   */
  private static readonly SITE_TABLE_KEY = 'customerSiteTable';
  siteFilter = '';

  private get tableCustomer(): string {
    return this.user_type == '1' ? String(localStorage.getItem('id')) : String(this.user_id);
  }

  private savedSiteTable(): { pageIndex: number; pageSize: number; filter: string; active: string; direction: 'asc' | 'desc' | '' } | null {
    try {
      const saved = JSON.parse(sessionStorage.getItem(CustomerDashboardComponent.SITE_TABLE_KEY) ?? 'null');
      return saved && saved.customer === this.tableCustomer ? saved : null;
    } catch {
      return null;
    }
  }

  saveSiteTable() {
    try {
      sessionStorage.setItem(CustomerDashboardComponent.SITE_TABLE_KEY, JSON.stringify({
        customer: this.tableCustomer,
        pageIndex: this.paginator?.pageIndex ?? 0,
        pageSize: this.paginator?.pageSize ?? 5,
        filter: this.siteFilter,
        active: this.sort?.active ?? '',
        direction: this.sort?.direction ?? '',
      }));
    } catch { /* storage blocked: the table just starts on page 1 */ }
  }

  /** Before the paginator / sort are given to the data source, so it uses them on the first render. */
  private restoreSiteTable() {
    const saved = this.savedSiteTable();
    if (!saved) {
      return;
    }
    if (saved.filter) {
      this.siteFilter = saved.filter;
      this.dataSource.filter = saved.filter;
    }
    if (this.sort && saved.active) {
      this.sort.active = saved.active;
      this.sort.direction = saved.direction;
    }
    if (this.paginator) {
      this.paginator.pageSize = saved.pageSize;
      this.paginator.pageIndex = saved.pageIndex;
    }
  }

  applySiteFilter(filterValue: string) {
    this.siteFilter = filterValue.trim().toLowerCase();
    this.dataSource.filter = this.siteFilter;
    if (this.paginator) {
      this.paginator.firstPage();
    }
    this.saveSiteTable();
  }

  applyFilter(filterValue: string) {
    filterValue = filterValue.trim(); // Remove whitespace
    filterValue = filterValue.toLowerCase(); // Datasource defaults to lowercase matches
    this.dataSource.filter = filterValue;
    this.dataSource1.filter = filterValue;
  }

  addbut() {
    window.alert("addbutton");
  }
  editbut() {
    window.alert("editbutton");
  }
  alarmTable() {
    this.showAlarm = true;
    this.getCustomerAlarms();
  }
  AlarmTableClose() {
    this.showAlarm = false;
  }
  home() {
    localStorage.removeItem('customer');
    location.reload();
  }


  getAlarmGraph() {
    if (this.user_type == "1") {
      this.data1 = { "id": JSON.parse(localStorage.getItem("id")), }
    } else {
      this.data1 = { "id": this.user_id }
    }
    // Alarm endpoints live on the alarm server (environment.alarmApiUrl).
    this.alarmApi.customerAlarmGraph(this.data1.id).subscribe(
      response => {

        // highcharts = Highcharts;
        this.lineChartOptions = {
          colorCount: '4',
          colors: ['#90ED7D', '#ff7a01', '#7cb5ec', '#058DC7'],
          chart: {
            type: "spline",
            backgroundColor: "#222222",

            overflow: 'scroll'
          },

          credits: {
            enabled: false
          },
          xAxis: {
            labels: {
              style: {
                color: 'white',
              },
            },
            categories: ['Alarms Type']
          },
          yAxis: {
            title: {
              style: { color: 'white', },
              text: "Value"
            },
            labels: {
              style: {
                color: 'white'
              }
            }
          },



          tooltip: {
            valueSuffix: ""
          },
          legend: {
            itemStyle: { color: 'white', },
          },
          series: response["Data"]
        }
        console.log("graph data", this.lineChartOptions)
      });

  }
  getCustomerDetails() {
    if (this.user_type == "1") {
      this.data1 = { "id": JSON.parse(localStorage.getItem("id")) }
    } else {
      this.data1 = { "id": this.user_id }
    }

    console.log("data in customer details:", this.data1)
    this.userService.getCustomerDetails(this.data1).subscribe(
      response => {
        let responseData = response['data'];
        let customerData = responseData['customer'];
        this.customerDetails.id = customerData['id'];
        this.customerDetails.username = customerData['username'];
        this.customerDetails.email = customerData['email'];
        this.customerDetails.contactNumber = customerData['Contact_number'];
        this.customerDetails.name = customerData['first_name'] + " " + customerData['last_name'];
        this.customerDetails.address = responseData['address'];
        this.customerDetails.totalProperties = responseData['total_sites'];
      },
      error => { }
    );
  }


  getCustomerSiteLists() {
    if (this.user_type == "1") {
      this.data1 = { "id": JSON.parse(localStorage.getItem("id")) }
    } else {
      this.data1 = { "id": this.user_id }
    }
    console.log("data in site details########:", this.data1)
    this.dataService.getWarehouseList(this.data1).subscribe(
      response => {
        let sites = [];
        for (let i = 0; i <= response['site'].length - 1; i++) { /*users.push(createNewUser(i));*/
          //console.log(response['site'][i]);
          let data = response['site'][i];
          let is_pf_visible = data['is_pf_visible']
          let is_carbon_emission_visible = data['is_carbon_emission_visible']

          let is_load_graph_visible = data["is_loadGraph_visible"]
          let show_dg_mains_run_time = data['show_dg_mains_run_time']
          let dg_fuel_system_installed = data["dg_fuel_system_installed"]
          let customer_visible_dg_fuel_data = data["customer_visible_dg_fuel_data"]
          let is_hourly_data_visible = data["is_hourly_data_visible_customer"]
          let smContact;
          let smName;
          let TypeOfSite;
          let site_type = data['site_type']
          if (site_type == '1') {
            TypeOfSite = 'WH METERING'
          }
          else if (site_type == '2') {
            TypeOfSite = 'WH_ENERGY SAVING'
          }
          else if (site_type == '5') {
            TypeOfSite = 'WH_SUBMETERING'
          }
          else if (site_type == '3') {
            TypeOfSite = 'firealarm_monitoring_system'
          }
          else if (site_type == '4') {
            TypeOfSite = 'firealarm_equipments_system'
          }
          if (data['site_manager_contact']) {

            smContact = data['site_manager_contact']

          }
          else {
            smContact = "-";
          }
          if (data['site_manager']) {

            smName = data['site_manager']
          }
          else {
            smName = "No Site Manager allocated";
          }
          sites.push({
            "siteid": data['id'],
            "sitename": data['site_name'],
            'sitetype': TypeOfSite,
            "contact": smContact,
            "siteaddr": data['location'],
            "sitemanager": smName,
            "is_pf_visible": is_pf_visible,
            "is_carbon_emission_visible": is_carbon_emission_visible,
            "is_load_graph_visible": is_load_graph_visible,
            "show_dg_mains_run_time": show_dg_mains_run_time,
            "dg_fuel_system_installed": dg_fuel_system_installed,
            "customer_visible_dg_fuel_data": customer_visible_dg_fuel_data,
            "is_hourly_data_visible": is_hourly_data_visible
          });

        }
        this.dataSource = new MatTableDataSource(sites);
        this.restoreSiteTable();
        this.dataSource.paginator = this.paginator;  //mandeep
        this.dataSource.sort = this.sort;  //mandeep

      },
      error => { }
    );
  }

  //Here is define function for getting site snapshot(energy-saved, saved% etc)
  getCustAllSiteSnapshot() {
    if (this.user_type == "1") {
      this.data1 = { "id": JSON.parse(localStorage.getItem("id")), "user_type": this.user_type }
    } else {
      this.data1 = { "id": this.user_id, "user_type": this.user_type }
    }
    this.userService.getCustomerSnapshot(this.data1).subscribe(
      response => {
        console.log('Here is data for customer snapshot ', response);
        this.CustenergyConsumed = response['energy_consumed'];
        this.CustsavedEnergy = response['saved_energy'];
        this.CustpercentageSaved = response['percentage_saved']
        if ('carbon_saved' in response) {
          this.is_carbon_emission_visible = true;
          this.CustcarbonSaved = response['carbon_saved']
        }
      });
  }
  openSiteDashboard(row: any): void {
    let siteType = row.sitetype;
    let siteId = row.siteid;
    let siteName = row.sitename;
    let is_pf_visible = row.is_pf_visible;
    let is_carbon_emission_visible = row.is_carbon_emission_visible
    let is_load_graph_visible = row.is_load_graph_visible;
    let dg_fuel_system_installed = row.dg_fuel_system_installed
    console.log("carbon_emission_visible : ", is_carbon_emission_visible)
    localStorage.setItem("pf_visible", is_pf_visible);
    localStorage.setItem("carbon_emission_visible", is_carbon_emission_visible);
    localStorage.setItem("is_load_graph_visible", is_load_graph_visible);
    localStorage.setItem('current_customer', this.user_id)
    localStorage.setItem("show_dg_mains_run_time", row.show_dg_mains_run_time)
    localStorage.setItem("dg_fuel_system_installed", dg_fuel_system_installed)
    localStorage.setItem("customer_visible_dg_fuel_data", row.customer_visible_dg_fuel_data)
    localStorage.setItem("is_hourly_data_visible", row.is_hourly_data_visible)
    console.log("site type going to set is : ", siteType)
    console.log("dg/mains runtime value", row.show_dg_mains_run_time)

    if (siteType == "WH METERING") {
      this.dataService.changeMessage("wh_metering");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("wh_metering", 'true');

    }
    else if (siteType == "WH_ENERGY SAVING") {
      this.dataService.changeMessage("energy_saving");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("energy_saving", 'true');
    }
    else if (siteType == "WH_SUBMETERING") {
      this.dataService.changeMessage("submetering");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("submetering", 'true');

    }
    else if (siteType == "firealarm_monitoring_system") {
      this.dataService.changeMessage("firealarm_monitoring_system");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("firealarm_monitoring_system", 'true');
    }
    else if (siteType == "firealarm_equipments_system") {
      this.dataService.changeMessage("firealarm_equipments_system");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("firealarm_equipments_system", 'true');
    }
    else {
      // Asset Tracking
    }
  }

  openSiteDashOnAlarmClick(row: any): void {
    console.log('%%%%%%%%%%%%%%%%%%%%', row)
    let siteType = row.sitetype;
    let siteId = row.siteid;
    let siteName = row.sitename;
    console.log("site type going to set is : ", siteType)
    if (siteType == "WH_Metering") {
      this.dataService.changeMessage("wh_metering");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("wh_metering", 'true');
    }
    else if (siteType == "WH_Energy_Saving") {
      this.dataService.changeMessage("energy_saving");
      localStorage.setItem('siteId', siteId);
      localStorage.setItem("sitename", siteName);
      localStorage.setItem("energy_saving", 'true');

    }
    else {
      // Asset Tracking
    }
  }


  getCustomerAlarms() {
    if (this.user_type == "1") {
      this.data1 = { "id": JSON.parse(localStorage.getItem("id")) }
    } else {
      this.data1 = { "id": this.user_id }
    }
    // Open alarms per site from the alarm server; the Alarms tile is their total.
    this.alarmApi.customerSiteAlarms(this.data1.id).subscribe(
      sites => {
        const data = sites.map(site => ({
          "siteid": site.site_id,
          "sitename": site.site_name,
          "gateway_alarms": countGroup(site, GATEWAY_ALARMS),
          "consumption_alarms": countGroup(site, CONSUMPTION_ALARMS),
          "power_alarms": site.total_alarm_count - countGroup(site, GATEWAY_ALARMS) - countGroup(site, CONSUMPTION_ALARMS),
          "totalalarms": site.total_alarm_count,
          "sitetype": site.site_type,
        }));
        this.Custalarms = data.reduce((sum, row) => sum + row.totalalarms, 0);
        this.dataSource1 = new MatTableDataSource(data);
        if (this.alarmPaginatorRef) this.dataSource1.paginator = this.alarmPaginatorRef;
        if (this.alarmSortRef) this.dataSource1.sort = this.alarmSortRef;

      },
      error => { }
    );

  }
}
/** Constants used to fill up our data base. */

export interface UserData {
  siteid: string;
  sitename: string;
  sitetype: string;
  contact: string;
  avgsaving: string;
  min: string;
  max: string;
}

/** Alarm names (as the alarm server returns them) per column of the customer alarm table. */
const GATEWAY_ALARMS = ['Gateway Disconnected', 'Gateway Service / Modbus Issue', 'Gateway Overheat', 'Meter Disconnected'];
const CONSUMPTION_ALARMS = ['High Consumption', 'Low Consumption', 'Meter Reading Issue', 'Bypassed (No Saving)',
  'Operation Hours Increased', 'Consumption Spike'];

function countGroup(site: CustomerSiteAlarms, names: string[]): number {
  return names.reduce((sum, name) => sum + (site.alarms?.[name] ?? 0), 0);
}
