import { GlobalService } from './../services/global.service';
import { DataService } from './../services/data.service';
import { Component, OnInit, Input, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SHARED_MAT_MODULES } from '../shared/material-imports';
import { CustomerDashboardComponent } from '../customer-dashboard/customer-dashboard.component';
import { WarehouseComponent } from '../warehouse/warehouse.component';
import { BaselineComponent } from '../baseline/baseline.component';
import { AdminComponent } from '../admin/admin.component';
import { SuperAdminComponent } from '../super-admin/super-admin.component';
import { WhMeteringComponent } from '../wh-metering/wh-metering.component';
import { FirePumpAlarmComponent } from '../fire-pump-alarm/fire-pump-alarm.component';
import { FemsComponent } from '../fems/fems.component';
import { SubmeteringComponent } from '../submetering/submetering.component';
import { LoadGraphComponent } from '../load-graph/load-graph.component';
import { LightsWattDataComponent } from '../lights-watt-data/lights-watt-data.component';
import { HighchartsStandaloneComponent } from '../highcharts/highcharts-standalone.component';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { Observable, from } from 'rxjs';
import { map } from 'rxjs/operators';
import { Router } from '@angular/router';
import { TokenService } from '../services/token.service';
import { changePassword } from '../models/changepassword';
import { Forgotpassword } from './../models/forgotpassword';
import { UserService } from '../services/user.service';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { MatDialog } from '@angular/material/dialog';
import { DialogSwitchdashComponent } from '../dialog-switchdash/dialog-switchdash.component';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
  standalone: true,
  imports: [
    CommonModule,
    CustomerDashboardComponent,
    WarehouseComponent,
    BaselineComponent,
    AdminComponent,
    // Every <app-*> used in dashboard.component.html must be listed here,
    // otherwise Angular renders it as an empty unknown element.
    SuperAdminComponent,
    WhMeteringComponent,
    FirePumpAlarmComponent,
    FemsComponent,
    SubmeteringComponent,
    LoadGraphComponent,
    LightsWattDataComponent,
    MatSidenavModule,
    MatToolbarModule,
    MatIconModule,
    MatListModule,
    MatMenuModule,
    MatButtonModule,
    MatDialogModule
  , ...SHARED_MAT_MODULES]
})
export class DashboardComponent implements OnInit {
  isSupperAdmin = true;

  siteId: any;

  title = 'Common Dashboard';
  dashboardType: string;
  infoToken: { token: string; };   //shahid
  Result = 0;
  msg: string;
  isCollapsed: boolean = false;
  modalOpen: boolean = false;
  userActName = localStorage.getItem('account');
  chngpwd: { token: string; old_password: string; new_password: string; }; // shahid
  oldpwd: string;
  token = localStorage.getItem('token');
  changePasswordModel = new changePassword(this.token, '', '');

  superAdmin: boolean = false;
  admin: boolean = false;
  customer: string;
  customerUser: boolean = false;
  cat: any;
  cunsData: any;
  saveData: any;
  myObj = JSON.parse(localStorage.getItem("account"));

  userType = this.myObj["UserType"];
  user_id = this.myObj["id"];
  UserName = this.myObj["username"];
  whouser: any;
  Highcharts = Highcharts;
  wh_metering: any;
  energy_saving: any;
  firealarm_equipments_system: any;
  firealarm_monitoring_system: any;
  submetering: any;
  warehouseName: string;
  sessionVerify: string; //for session verification    shahid
  baselineVisibility: boolean = true;

  // Variables for Breadcrumb
  ifCustDashboard: boolean = false;
  ifSiteDashboard: boolean = false;

  user_category: any;

  isHandset$: Observable<boolean> = this.breakpointObserver.observe(Breakpoints.Handset)
    .pipe(
      map(result => result.matches)
    );

  userService: any;

  constructor(private data: DataService, private breakpointObserver: BreakpointObserver,
    private router: Router, private tokenService: TokenService, private global: GlobalService,
    private user_service: UserService, public dialog: MatDialog) { }

  ngOnInit() {
    this.siteId = localStorage.getItem('siteId');

    window.addEventListener('storage', (event) => {
      if (event.storageArea == localStorage) {
        let token = localStorage.getItem("token")
        if (token == undefined) {
          this.router.navigate(["/login"]);
        }
      }
    }, false);

    let myObj = JSON.parse(localStorage.getItem("account"));

    this.verifySession();

    if (myObj['UserType'] == 1) {
      this.data.changeMessage("superadmin");
      // this.baselineVisibility=true;
    }

    else if (myObj['UserType'] == 4 || myObj['UserType'] == 5) {
      this.data.changeMessage("customer");
      // this.baselineVisibility=true;
    }
    else if (myObj['UserType'] == 2) {
      this.data.changeMessage("fireAlarm")
    }

    else {
      // Handle Site manager view here
    }


    this.data.currentMessage.subscribe(response => this.dashboardType = response);


    if (this.dashboardType == 'customer' &&
      (myObj['UserType'] == 1 ||
        myObj['UserType'] == 2 ||
        myObj['UserType'] == 3
      )
    ) {
      this.ifCustDashboard = true;
      this.baselineVisibility = true;
    }

    else if (this.dashboardType == 'wh_metering') {
      /**
      * If the dashboard type is WH Metering, WH Energy Saving or WH Asset Tracking
      */

      /**
      * If the user is admin or superadmin then set the customer dashboard also to true
      */
      if (myObj['UserType'] == 1 ||
        myObj['UserType'] == 2 ||
        myObj['UserType'] == 3
      ) {
        this.ifCustDashboard = true;
      }

      else if (myObj['UserType'] == 4 || myObj['UserType'] == 5) {
        // If user is customer then
        // customer dashboard shall be visible
        this.ifCustDashboard = true;
        this.baselineVisibility = true;
      }

      else {
        // If user is site manager,
        // then customer dashboard shall not be visible
        this.ifCustDashboard = false;
      }

      // Site Dashboard is visible to all Superadmin, Admins,
      // Aviconn User, Customer, Site Manager
      this.ifSiteDashboard = true;
    }

    else if (this.dashboardType == 'energy_saving') {
      if (myObj['UserType'] == 1 ||
        myObj['UserType'] == 2 ||
        myObj['UserType'] == 3
      ) {
        this.ifCustDashboard = true;
      }
      else {
        this.ifCustDashboard = false;
      }

      this.ifSiteDashboard = true;
    }

    console.log("Dashboard Type :" + this.dashboardType);
    this.customer = localStorage.getItem('customer');
    console.log("user login by", this.customer);
    // this account.username

    this.user_category = localStorage.getItem('user_category');
    console.log("user login by user caterory ", this.user_category);

    this.whouser = localStorage.getItem('whouser');
    console.log("User login by pta nhi", this.whouser)

    this.wh_metering = localStorage.getItem('wh_metering');
    console.log("dashboard type is WH_M", this.wh_metering)

    this.energy_saving = localStorage.getItem('energy_saving');
    console.log("Dashboard type is WH_S", this.energy_saving)

    this.firealarm_monitoring_system = localStorage.getItem('firealarm_monitoring_system');
    console.log("Dashboard type is WH_monitoring", this.firealarm_monitoring_system)

    this.firealarm_equipments_system = localStorage.getItem('firealarm_equipments_system');
    console.log("Dashboard type is WH_management", this.firealarm_equipments_system)

    this.warehouseName = localStorage.getItem('siteName');

    this.submetering = localStorage.getItem('submetering')
    console.log("dashboard type is wh_submetering")

    //Here is handling for baseline and jump dashboard
    if ((this.wh_metering == true) && (this.energy_saving == true)) {
      this.baselineVisibility = true;
    }

    if (localStorage.getItem('token') && localStorage.getItem('account')) {
      this.global.me = JSON.parse(localStorage.getItem('account'));
      this.getToken();
    }

    else {
      this.router.navigate(['/login']);
    }
  }

  verifySession() {
    this.infoToken = { "token": localStorage.getItem("token") }
    this.user_service.validateToken(this.infoToken).subscribe
      (
        response => {
          this.sessionVerify = response['result']
          if (this.sessionVerify == 'true') {
            console.log(this.sessionVerify + 'Session verified')
          }
          else {
            localStorage.clear();
            localStorage.removeItem('token');
            this.router.navigate(['/login']);
          }
        }
      )
  }

  dgFuelGraph() {
    this.data.changeMessage("loadData");
  }
  getToken() {
    this.tokenService.getToken().subscribe
      (
        response => {
          this.infoToken = response;
          console.log('My-token', response);
        },

        error => {
          console.log('error', error);
        }
      );
  }

  baseline() {
    console.log("baseline html hit")
    this.data.changeMessage("baseline");
    localStorage.setItem('siteId', this.siteId);
    localStorage.setItem("baseline", 'true');
  }

  /* Top bar page name and the Change Password dialog (2026-11-27). */
  currentYear = new Date().getFullYear();
  showPasswordDialog = false;
  private static readonly PAGE_NAMES: Record<string, string> = {
    superadmin: 'Home', customer: 'Customer', whouser: 'Site', energy_saving: 'Site',
    wh_metering: 'Site Metering', baseline: 'Baseline', admin: 'Admin', lightsData: 'Lights Data',
    firealarm_monitoring_system: 'Fire Pump', firealarm_equipments_system: 'Fire Equipment',
    fireAlarm: 'Fire Alarm', fems: 'Fire Equipment', loadData: 'Load Data', submetering: 'Sub-metering',
  };

  get pageName(): string {
    return DashboardComponent.PAGE_NAMES[this.dashboardType] ?? '';
  }

  openPasswordDialog() {
    this.changePasswordModel.oldpassword = '';
    this.changePasswordModel.newpassword = '';
    this.showPasswordDialog = true;
  }

  closePasswordDialog() {
    this.showPasswordDialog = false;
  }

  logOut() {
    console.log('system is going to logout')
    localStorage.clear();
    localStorage.removeItem('token');
    this.router.navigate(['/login']);
    console.log('system is successfully logout')
  }

  home() {
    this.ifSiteDashboard = false;
    this.ifCustDashboard = false;
    localStorage.removeItem('customer');
    localStorage.removeItem('whouser');
    localStorage.removeItem('wh_metering');
    localStorage.removeItem('energy_savinging');


    location.reload();
  }



  customerPage() {
    this.ifSiteDashboard = false;
    localStorage.removeItem('whouser');
    localStorage.removeItem('wh_metering');
    localStorage.removeItem('energy_savinging');
    location.reload();
  }


  Super_Admin_Home() {
    this.ifSiteDashboard = false;
    this.ifCustDashboard = false;
    localStorage.removeItem('customer');
    localStorage.removeItem('whouser');
    localStorage.removeItem('wh_metering');
    localStorage.removeItem('energy_savinging');

    location.reload();

    console.log("Super_Admin_Home Clicked at dashboard")
  }

  onChangepwd() {
    console.log("New Password :", this.changePasswordModel.newpassword);
    this.chngpwd = {
      'token': this.token,
      'old_password': btoa(this.changePasswordModel.oldpassword),
      'new_password': btoa(this.changePasswordModel.newpassword)
    };

    this.user_service.changePassword(this.chngpwd).subscribe
      (
        response => {
          //console.log("server_Res: ", data);
          if (response['result'] == '1') {
            this.data.success(response['msg']);
            this.closePasswordDialog();
          }
          else {
            this.data.warn(response['msg']);
          }
        },

        error => {
          console.log("Server Error: ", error);
        }
      );
  }

}
