import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { signedInGuard } from './signed-in.guard';

// Login is the landing page, so it stays in the initial bundle. Every other
// screen is lazy-loaded and only downloaded when the user navigates to it,
// and needs a signed-in user (signedInGuard: otherwise back to the login page).
const routes: Routes = [
  { path: '', component: LoginComponent },
  { path: 'login', component: LoginComponent },
  { path: 'dashboard', canActivate: [signedInGuard], loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent) },
  { path: 'superadmin', canActivate: [signedInGuard], loadComponent: () => import('./super-admin/super-admin.component').then(m => m.SuperAdminComponent) },
  { path: 'comingsoon', canActivate: [signedInGuard], loadComponent: () => import('./coming-dash/coming-dash.component').then(m => m.ComingDashComponent) },
  { path: 'customer', canActivate: [signedInGuard], loadComponent: () => import('./customer-dashboard/customer-dashboard.component').then(m => m.CustomerDashboardComponent) },
  { path: 'warehouse', canActivate: [signedInGuard], loadComponent: () => import('./warehouse/warehouse.component').then(m => m.WarehouseComponent) },
  { path: 'whmetering', canActivate: [signedInGuard], loadComponent: () => import('./wh-metering/wh-metering.component').then(m => m.WhMeteringComponent) },
  { path: 'baseline', canActivate: [signedInGuard], loadComponent: () => import('./baseline/baseline.component').then(m => m.BaselineComponent) },
  { path: 'admin', canActivate: [signedInGuard], loadComponent: () => import('./admin/admin.component').then(m => m.AdminComponent) },
  { path: 'firePumpAlarm', canActivate: [signedInGuard], loadComponent: () => import('./fire-pump-alarm/fire-pump-alarm.component').then(m => m.FirePumpAlarmComponent) },
  { path: 'fems', canActivate: [signedInGuard], loadComponent: () => import('./fems/fems.component').then(m => m.FemsComponent) },
  { path: 'load_graph', canActivate: [signedInGuard], loadComponent: () => import('./load-graph/load-graph.component').then(m => m.LoadGraphComponent) }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
