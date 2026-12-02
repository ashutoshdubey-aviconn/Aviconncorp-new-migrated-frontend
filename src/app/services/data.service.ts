
import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { HttpClient, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from 'src/environments/environment.prod';
import { MatSnackBar, MatSnackBarConfig } from '@angular/material/snack-bar';

@Injectable({
  providedIn: 'root'
})

export class DataService {
  baseUrl: string = environment.apiUrl;
 
  public isLoading: boolean = false;
  public isModalLoading: boolean = false;
  private messageSource = new BehaviorSubject<string>("superAdmin");
  currentMessage = this.messageSource.asObservable();

  constructor(private http: HttpClient,public snackBar: MatSnackBar, private zone: NgZone) {
    // Browser Back / Forward between the dashboard pages (2026-11-26).
    window.addEventListener('popstate', (event: PopStateEvent) => this.restorePage(event.state));
  }

  /*
   * The pages (Home, Customer, Site, Baseline, ...) all live on /dashboard and are
   * switched with changeMessage(), so the browser had no history entry for them and
   * Back left the dashboard (and landed on Home). Each page change on /dashboard now
   * pushes a history entry holding the page and a copy of the page keys in
   * localStorage (site, customer, flags); Back / Forward restores both.
   * Login keys are never copied or changed.
   */
  private static readonly KEEP_KEYS = new Set(['token', 'account', 'epoch_time', 'USE_MOCK_API', 'sidenavOpen']);
  private static readonly STATE_KEY = 'avcPage';

  private pageKeys(): Record<string, string> {
    const keys: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !DataService.KEEP_KEYS.has(key)) {
        keys[key] = localStorage.getItem(key) ?? '';
      }
    }
    return keys;
  }

  private recordPage(page: string): void {
    if (typeof window === 'undefined' || window.location.pathname !== '/dashboard') {
      return;
    }
    const entry = { page, keys: this.pageKeys() };
    const current = history.state?.[DataService.STATE_KEY];
    const state = { ...(history.state ?? {}), [DataService.STATE_KEY]: entry };
    if (!current) {
      history.replaceState(state, '');   // first page on /dashboard
    } else if (current.page !== page) {
      history.pushState(state, '');
    } else {
      history.replaceState(state, '');   // same page (e.g. another site): keep the latest keys
    }
  }

  private restorePage(state: any): void {
    const entry = state?.[DataService.STATE_KEY];
    if (!entry?.page || window.location.pathname !== '/dashboard') {
      return;
    }
    const keys: Record<string, string> = entry.keys ?? {};
    for (const key of Object.keys(this.pageKeys())) {
      if (!(key in keys)) {
        localStorage.removeItem(key);
      }
    }
    for (const [key, value] of Object.entries(keys)) {
      localStorage.setItem(key, value);
    }
    this.zone.run(() => this.messageSource.next(entry.page));
    this.scrollToTop();
  }

  private scrollToTop(): void {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }
  
  showLoader(isModal: boolean = false) {
    if (isModal) {
      this.isModalLoading = true;
    } else {
      this.isLoading = true;
    }
  }

  hideLoader(isModal: boolean = false) {
    if (isModal) {
      this.isModalLoading = false;
    } else {
      this.isLoading = false;
    }
  }
  private getAuthHeaders(){
    const token = localStorage.getItem('token');
    const httpHeaders = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return {headers:httpHeaders};
  }
  data(data:any){
    return this.http.post(this.baseUrl + 'data/', data)
  }

  errorHandler(error: HttpErrorResponse){
    return throwError(() => error.message || "Server Error");
  }


  removeToken(usertoken: any):Observable<any> {
    return this.http.delete(this.baseUrl + 'movie/' + usertoken + '/' , this.getAuthHeaders());

  }
  
  changeMessage(message: string){
    console.log("New message source received :"+message);
    const pageChanged = this.messageSource.value !== message;
    this.messageSource.next(message);
    // A new page starts at its top; before (2026-12-02) it kept the previous page's scroll
    // position, so Customer / Site / Baseline opened half-way down.
    if (pageChanged) {
      this.scrollToTop();
    }
    // Next tick: callers set their localStorage keys (siteId, baseline, ...) right after
    // changeMessage(), and the new page sets more in ngOnInit; the entry must hold them.
    setTimeout(() => this.recordPage(message));
  }
  
  getGraphData(data:any){
    return this.http.post(this.baseUrl + 'getSiteDailyConsumptionData/',data, this.getAuthHeaders());
  }

  getSiteHourlyConsumptionData(data:any){
    return this.http.post(this.baseUrl + 'getSiteHourlyConsumptionData/', data,this.getAuthHeaders());
  }
  
  getWarehouseList(data:any)
  {
    return this.http.post(this.baseUrl + 'getCustomerSites/',data,  this.getAuthHeaders())
      .pipe(catchError(err => this.errorHandler(err)));
  }

  getSiteInfo(data: any) {
    return this.http.post(this.baseUrl + 'site-details/', data,this.getAuthHeaders());
  }

  getPowerSrcDistData(data: any) {
    return this.http.post(this.baseUrl + 'getPowerSrcDistData/', data,this.getAuthHeaders());
  }

  getDailyPowerSrcDistData(data: any){
    return this.http.post(this.baseUrl + 'getDailyPowerSrcDistData/', data,this.getAuthHeaders());
  }

  getDailyPowerSrcDistDataTime(data: any){
    return this.http.post(this.baseUrl + 'getDailyPowerSrcDistDataTime/', data,this.getAuthHeaders());
  }

  getHourlyPowerSrcDistDataTime(data: any){
    return this.http.post(this.baseUrl + 'getHourlyPowerSrcDistDataTime/', data,this.getAuthHeaders());
  }

  getHourlyPowerSrcDistData(data:any){
    return this.http.post(this.baseUrl + 'getHourlyPowerSrcDistData/', data,this.getAuthHeaders());
  }
  fetchBaselineData(data:any){
    return this.http.post(this.baseUrl + 'fetchBaseline/', data,this.getAuthHeaders())
  }
  saveBaselineData(data:any){
    return this.http.post(this.baseUrl + 'saveBaseline/', data,this.getAuthHeaders())
  }
  switchSiteDashboardApi(data:any){
    return this.http.post(this.baseUrl+"switchSiteDashboard/",data,this.getAuthHeaders());
  }
//Here is implementation of sucess and error msgs

  config: MatSnackBarConfig = {
    duration: 3000,
    horizontalPosition: 'right',
    verticalPosition: 'top'
  }


  success(msg) {
    this.config['panelClass'] = ['notification', 'success'];
    this.snackBar.open(msg, '',this.config);
  }

  warn(msg) {
    this.config['panelClass'] = ['notification', 'warn'];
    this.snackBar.open(msg, '', this.config);
  }
  switchSiteDashboard(data:any){
  return this.http.post(this.baseUrl+"switchSiteDashboard/",data,this.getAuthHeaders());
  }

  saveInventoryData(data:any){
    return this.http.post(this.baseUrl+"saveInventoryData/", data,this.getAuthHeaders())
  }
  editInventoryData(data:any){
    return this.http.post(this.baseUrl+'editInventoryData/', data,this.getAuthHeaders())
  }

  deleteInventoryData(data:any){
    return this.http.post(this.baseUrl+'deleteInventoryData/', data,this.getAuthHeaders())
  }

  fireDevicefetchdata(data:any){
    return this.http.post(this.baseUrl+'fireDevicefetchdata/',data,this.getAuthHeaders())
  }
  fetchfireDeviceTypeData(data:any){
    return this.http.post(this.baseUrl+'fireDeviceTypefetch/',data,this.getAuthHeaders())
  }
  fireDeviceTypeAdd(data:any){
    return this.http.post(this.baseUrl+'fireDeviceTypeAdd/',data,this.getAuthHeaders())
  }
  fireDeviceSnapshotApi(data:any){
    return this.http.post(this.baseUrl+'snapShotApi/',data,this.getAuthHeaders())
  }
  lightsData(data:any){
    return this.http.post(this.baseUrl+'lightsDataApi/',data,this.getAuthHeaders())
  }
  fansData(data:any){
    return this.http.post(this.baseUrl + 'FansDataApi/',data,this.getAuthHeaders())
  }
  expiredDeviceslist(data:any){
    return this.http.post(this.baseUrl + 'expireddevicesList/',data,this.getAuthHeaders())  
  }
  avgDataValue(data:any){
    return this.http.post(this.baseUrl + 'avgData/',data,this.getAuthHeaders())
  }
  excelDataValue(data:any){
    // Sends the login token: DownloadExcel/ needs a login since 2026-12-03.
    const token = localStorage.getItem('token');
    const headers = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return this.http.post(this.baseUrl + 'DownloadExcel/', data, {observe: "response", responseType: "blob", headers})
  }

  load_live_graph(data:any){
    return this.http.post(this.baseUrl+"liveDataLoadGraph/", data, this.getAuthHeaders())
  }


  load_graph_every_sec(data:any){
    return this.http.post(this.baseUrl+"liveDataEverySecond/", data, this.getAuthHeaders())
  }

  //new load every sec api
  new_load_data_sec(data: any){
    return this.http.post(this.baseUrl+"liveLoadData/test", data, this.getAuthHeaders())
  }

  hourly_load_graph(data:any){
    return this.http.post(this.baseUrl+"loadDataPowerSource/test", data, this.getAuthHeaders())
  }

  daily_load_graph(data:any){
    return this.http.post(this.baseUrl+"dailyLoadGraph/", data, this.getAuthHeaders())
  }

  mains_dg_daily_load_graph(data:any){
    return this.http.post(this.baseUrl+"loadDataMainsDgDaily/", data, this.getAuthHeaders())
  }

  download_excel_load_data(data:any){
    const token = localStorage.getItem('token');
    const httpHeaders = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return this.http.post(this.baseUrl+"downloadExcelLoadData/", data, {observe:"response",responseType:"blob", headers:httpHeaders})
  }

  fetch_power_factor_fluctuation_data(data:any){
    return this.http.post(this.baseUrl+"fluctuatedPowerFactorData/", data, this.getAuthHeaders())
  }

  monthly_min_max_load_data(data:any){
    return this.http.post(this.baseUrl + 'monthlyMinMaxLoadData/', data, this.getAuthHeaders())
  }

  exportPFFluctuationData(data:any){
    const token = localStorage.getItem('token');
    const httpHeaders = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return this.http.post(this.baseUrl+"downloadExcelPFData/", data, {observe:"response",responseType:"blob", headers:httpHeaders})
  }

  exportMonthlyMinMaxData(data:any){
    const token = localStorage.getItem('token');
    const httpHeaders = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return this.http.post(this.baseUrl+"downloadExcelMonthlyMinMaxData/", data, {observe:"response",responseType:"blob", headers:httpHeaders})
  }

  dgFuelConsumptionData(data:any){
    return this.http.post(this.baseUrl+"dgFuelConsumptionData/", data, this.getAuthHeaders())
  }

  fetchDGFuelDataCustomeRange(data:any){
    return this.http.post(this.baseUrl + "fetchDGFuelDataCustomeRange/", data, this.getAuthHeaders());
  }
  dgFuelConsumptionMonthlyTrend(data:any){
    return this.http.post(this.baseUrl + "dgFuelMonthlyTrend/", data, this.getAuthHeaders());

  }

  dgFuelExcelExport(data:any){
    const token = localStorage.getItem('token');
    const httpHeaders = new HttpHeaders({'Content-Type': 'application/json; charset=utf-8', 'Authorization': 'Token ' + token});
    return this.http.post(this.baseUrl+ "dgFuelDataExcelExport/", data, {observe:"response",responseType:"blob", headers:httpHeaders})
  }
}
