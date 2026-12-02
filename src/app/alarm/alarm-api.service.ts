import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';

/** Priority labels the backend returns. */
export type AlarmPriority = 'High' | 'Medium' | 'Low' | string;

// ---- /api/alarmList/ -------------------------------------------------------

/** One line per active alarm type on a site. */
export interface AlarmTypeSummary {
  name: string;
  /** Sum of occurrences of this type. */
  count: number;
  priority: AlarmPriority;
  alarm_type: number;
}

export interface SiteAlarmList {
  status: number;
  /** Sum of occurrences across all active alarms. */
  total_alarm: number;
  high_priority: number;
  medium_priority: number;
  /** Number of open alarms (each counted once; total_alarm adds their repeats). */
  active_alarms: number;
  data: AlarmTypeSummary[];
}

// ---- /api/alarmListOnCustomerPage/ and /api/getCustAlarmGraph/ -------------

/** Open alarms of one of the customer's sites. */
export interface CustomerSiteAlarms {
  site_id: number;
  site_name: string;
  /** Alarm name (e.g. "Gateway Disconnected") -> number of open alarms. */
  alarms: Record<string, number>;
  total_alarm_count: number;
  site_type: string;
}

/** Customer page chart: one column series per alarm type. */
export interface CustomerAlarmGraph {
  Data: { name: string; data: number[]; type: string }[];
  alarm_name_list: string[];
}

// ---- /api/alarmListDetail/ -------------------------------------------------

/** One active alarm row of a given type, newest first. */
export interface SiteAlarmDetail {
  get_alarm_type_display: string;
  get_alarm_priority_display: AlarmPriority;
  power_source: string | null;
  r_phase: number | null;
  y_phase: number | null;
  b_phase: number | null;
  fuel_level: number | null;
  run_hours: number | null;
  /** First seen (ISO, server local time). */
  created: string;
  is_active: boolean;
  aisle_group: string | null;
  issue: string | null;
  occurrences: number;
  last_seen: string | null;
  /** How long the issue has been open: whole days, and text like "2 days 5 h" (null on older servers). */
  open_days?: number | null;
  open_for?: string | null;
}

// ---- /api/alarmTypeApi/ (Super_Admin only) ---------------------------------

export interface SuperAdminAlarm {
  alarm: string;
  Alarm_priority: number;
  site_id__site_name: string;
  /** First seen. */
  created_time: string;
  priority: AlarmPriority;
  site_id: number;
  customer_id: number;
  customer_name: string;
  source: string | null;
  aisle_group_id: number | null;
  aisle_group_name: string | null;
  leg_id: string | null;
  power_source: string | null;
  home_gateway_id: string | null;
  issue: string | null;
  alarm_type: number;
  last_seen: string | null;
  occurrences: number;
  /** How long the issue has been open: whole days, and text like "2 days 5 h". */
  open_days?: number | null;
  open_for?: string | null;
}

export interface CustomerAlarmGroup {
  customer_id: number;
  customer_name: string;
  alarm_list: SuperAdminAlarm[];
}

// ---- /api/alarmapi/ --------------------------------------------------------

export interface AlarmCount {
  Alarm_priority: number;
  site_id__site_name: string;
  alarm_count: number;
}

// ---- /api/snapshot/ --------------------------------------------------------

export interface SuperAdminSnapshot {
  current_date: string;
  /** Same count as the alarm list. */
  alarms: number;
  total_unit_consumed: number;
  total_energy_saved: number;
  total_saved_percentage: string;
}

// ---- /api/consumptionAlarms/ -----------------------------------------------

export interface ConsumptionAlarm {
  id: number;
  alarm_type: string;
  priority: AlarmPriority;
  aisle_group: string;
  created_time: string;
}

// ---- /api/gateway-status/ --------------------------------------------------

export type GatewayHealth = 'online' | 'offline' | 'modbus_issue';

export interface GatewayStatus {
  id: number;
  gateway_id: string;
  latitude: number | null;
  longitude: number | null;
  /** true = data received in the last hour. */
  status: boolean;
  /**
   * online / offline / modbus_issue (pings but no meter data: open "Gateway Service / Modbus Issue" alarm).
   * Missing on servers without it: derive from `status`.
   */
  health?: GatewayHealth;
  /** Start and text of the open gateway alarm behind `health`, if any. */
  health_since?: string | null;
  health_detail?: string | null;
  site_id: number;
  site_name: string;
  customer_name: string;
}

export interface Page<T> {
  status: number;
  count: number;
  limit: number;
  offset: number;
  results: T[];
}

// ---- /api/meter-disconnections/ --------------------------------------------

export interface MeterDisconnection {
  id: number;
  logged_site_id: number;
  meter_id: number;
  meter_number: number;
  meter_name: string;
  status: 'connected' | 'disconnected' | string;
  port_id: string;
  detection_window_start: string;
  detection_window_end: string;
  last_seen_at: string;
  created_at?: string;
  updated_at?: string;
}

export interface MeterDisconnectionQuery {
  site_id?: number;
  meter_number?: number;
  meter_id?: number;
  status?: 'connected' | 'disconnected';
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

/** Alarm type id the backend raises for meter disconnects. */
export const METER_DISCONNECT_ALARM_TYPE = 14;
/** Consumption Spike: meter jump or spike hour (backend type 17). */
export const CONSUMPTION_SPIKE_ALARM_TYPE = 17;

/** Dates are sent as YYYY/MM/DD. */
// ---- /api/consumptionSpikeSpread/ (Super_Admin only) -------------------------------

/** Day total of one aisle before / after the spread. Dates are YYYY/MM/DD. */
export interface SpreadDay {
  day: string;
  before: number;
  after: number;
}

/** A spike hour (first hour after a data gap carrying the gap's energy) that can be spread. */
export interface SpikeHourPreview {
  leg_id: string;
  aisle_name: string;
  /** YYYY/MM/DD HH:mm */
  spike_at: string;
  kwh: number;
  gap_from: string;
  gap_to: string;
  missing_hours: number;
  /** Gap hours without a row / stored as 0 because the gateway had no data (ERROR404). */
  empty_hours?: number;
  no_data_hours?: number;
  share_kwh: number;
  normal_hour_kwh: number;
  /** share x 24, and the aisle's daily average before the gap (null: unknown). */
  spread_day_kwh?: number;
  daily_average_kwh?: number | null;
  days: SpreadDay[];
  /** true: a doubt (warnings) - the night job leaves it, a person must decide. */
  manual_required?: boolean;
  warnings: string[];
}

/** A spike hour not offered yet: aisle not synced again, recovery running, or next hour not in. */
export interface WaitingSpikeHour {
  leg_id: string;
  aisle_name: string;
  at: string;
  kwh: number;
  missing_hours: number;
  reason: string;
}

/** One hour of a spread, kept for checking and undo. */
export interface SpreadHour {
  /** YYYY-MM-DDTHH:MM:SS */
  at: string;
  kind: 'empty' | 'no_data' | 'spike_hour';
  before: number | null;
  after: number;
}

export interface NotSpreadable {
  leg_id: string;
  aisle_name: string;
  at: string;
  kwh: number;
  normal_hour_kwh: number;
  reason: string;
}

/** A spread already applied for the day (not undone). */
export interface AppliedSpread {
  id: number;
  leg_id: string;
  aisle_name: string;
  spike_at: string;
  original_kwh: number;
  gap_from: string;
  hours: number;
  share_kwh: number;
  /** manual = spread by a person (applied_by), automatic = by the night job. */
  mode?: 'manual' | 'automatic';
  applied_by: string;
  applied_at: string;
  undone_at?: string | null;
  /** Undo is possible for 5 days after the spread. */
  undo_until?: string;
  can_undo?: boolean;
  empty_hours?: number;
  no_data_hours?: number;
  hours_detail?: SpreadHour[];
}

export interface ConsumptionSpikeSpreadResult {
  status: number;
  applied: boolean;
  spike_hours: SpikeHourPreview[];
  waiting?: WaitingSpikeHour[];
  not_spreadable: NotSpreadable[];
  applied_spreads: AppliedSpread[];
  spreads?: { id: number; leg_id: string; spike_at: string; hours: number; share_kwh: number; mode?: string }[];
}

export interface SpikeSpreadUndoResult {
  status: number;
  undone: number;
  hours_reverted?: number;
  estimated_hours_removed: number;
}

export interface SpreadHistory {
  status: number;
  site_id: number;
  from: string;
  to: string;
  count: number;
  spreads: AppliedSpread[];
}

// ---- /api/alarmLimits/ (Super_Admin only, 2026-12-02) ---------------------

/** Alarm limits of an aisle: normal = 7-day average after going live; High = normal + gap % of
 * (baseline - normal), or typed (rule of 2026-12-03). */
export interface AlarmLimitRow {
  aisle_id: number;
  leg_id: string | null;
  aisle_name: string;
  is_active: boolean;
  baseline: number | null;
  baseline_from: string | null;
  /** Days averaged for the stored normal. */
  normal_from: string | null;
  normal_to: string | null;
  /** "first": first days after a new baseline; "recent": last days with data (older baselines). */
  normal_days: 'first' | 'recent' | null;
  normal_daily_kwh: number | null;
  high_consumption_units: number | null;
  /** Bypassed fires at the baseline. */
  bypass_units: number | null;
  limits_manual: boolean;
  /** "worked out", "typed", "waiting until 08 Nov", "waiting for 7 days with data", "no baseline", "not worked out yet". */
  state: string;
}

export interface AlarmLimitSettings {
  limits_sample_days: number;
  /** High = normal + this % of (baseline - normal); default 50. */
  high_consumption_gap_percent: number;
  light_buffer_percent: number;
  light_buffer_manual: boolean;
}

export interface AlarmLimits {
  status: number;
  site_id: number;
  site_name: string;
  settings: AlarmLimitSettings;
  aisles: AlarmLimitRow[];
  msg?: string;
}

export type AlarmLimitChange =
  | { settings: Partial<Pick<AlarmLimitSettings, 'limits_sample_days' | 'high_consumption_gap_percent'>> }
  | { aisle_id: number; high_consumption_units: number }
  | { aisle_id: number; auto: true }
  | { light_buffer_auto: true }
  | { recalculate: true };

// ---- /api/aisleLights/ (Super_Admin only, 2026-12-02) ---------------------

/** One group of identical lights on an aisle, e.g. 40 x 20 W. */
export interface LightGroup {
  id?: number;
  label: string;
  watt: number;
  count: number;
}

/** An aisle with its lights and the units they allow (null: no lights or no hours). */
export interface AisleLightsRow {
  aisle_id: number;
  leg_id: string | null;
  aisle_name: string;
  is_active: boolean;
  data_site_id: number;
  buffer_percent: number;
  groups: LightGroup[];
  supply: 'EL' | 'NL';
  hours: number | null;
  lights: number;
  connected_kw: number;
  expected_daily_kwh: number | null;
  max_daily_kwh: number | null;
  max_hourly_kwh: number | null;
}

export interface AisleLights {
  status: number;
  site_id: number;
  site_name: string;
  buffer_percent: number;
  nl_operation_hours: number | null;
  aisles: AisleLightsRow[];
  totals: { lights: number; connected_kw: number; expected_daily_kwh: number; max_daily_kwh: number };
  msg?: string;
}

// ---- /api/alarmSettings/ (Super_Admin only) -------------------------------

/** "default" = no setting on the site: the alarm works as before (site fields and defaults). */
export type AlarmSettingMode = 'default' | 'auto' | 'manual' | 'off';

export interface AlarmSettingRow {
  alarm_type: number;
  alarm_name: string;
  group: 'Power' | 'Consumption' | 'Gateway';
  /** false: the type exists but nothing raises it yet. */
  raised: boolean;
  /** Unit of the manual threshold; null: no manual threshold (Auto / Off only). */
  unit: string | null;
  mode: AlarmSettingMode;
  threshold: number | null;
  email_software: boolean;
  email_ground: boolean;
  repeat_tolerance_percent: number | null;
}

export interface AlarmSettings {
  status: number;
  site_id: number;
  site_name: string;
  data: AlarmSettingRow[];
}

export interface AlarmSettingChange {
  alarm_type: number;
  mode: AlarmSettingMode;
  threshold?: number | null;
  email_software?: boolean;
  email_ground?: boolean;
  repeat_tolerance_percent?: number | null;
}

// ---- /api/syncStatus/ and /api/recoveryHistory/ (Super_Admin only) ---------

/** synced = data arriving; syncing = data missing, being asked from the gateway. */
export type SyncValue = 'synced' | 'syncing' | 'unknown';
/** Was missing data filled? ("received": the gateway's answer is being applied, a moment only.) */
export type RecoveryValue = 'not_needed' | 'recovered' | 'not_received' | 'received';

/** Synced / Syncing and recovery of one aisle (consumption) or power source (supply / load); no gap details. */
export interface SyncStatusRow {
  id: number;
  home_gateway_id: string;
  object_type: 'aisle' | 'power_source' | 'unknown';
  object_name: string;
  leg_id: string;
  power_source: number | null;
  sync: SyncValue;
  sync_display: string;
  last_sync_at: string | null;
  recovery: RecoveryValue;
  recovery_display: string;
  /** When missing data was last recovered (null: never). */
  last_recovered_at: string | null;
  /** Syncing rows: times the server asked the gateway for this aisle's missing data (0 = not asked yet). */
  attempts: number;
  max_attempts: number;
  /** Syncing rows: when it was last asked. */
  last_requested_at: string | null;
}

export interface SyncStatus {
  status: number;
  site_id: number;
  site_name: string;
  total: number;
  counts: { sync: Record<SyncValue, number>; recovery: Record<RecoveryValue, number> };
  data: SyncStatusRow[];
}

/** One recovery request (a gap asked from a gateway), newest first. */
export interface RecoveryRequest {
  id: number;
  recovery_type: 'hourly_consumption' | 'daily_consumption' | 'load_runtime';
  recovery_type_display: string;
  status: 'requested' | 'response_received' | 'applied' | 'verified' | 'failed' | 'timeout';
  gateway_id: string | null;
  object_name: string;
  leg_id: string | null;
  power_source: number | null;
  missing_from: string;
  missing_to: string | null;
  expected_slots: number;
  recovered_slots: number;
  error_slots: number;
  attempt: number;
  requested_at: string;
  response_received_at: string | null;
  applied_at: string | null;
  verified_at: string | null;
  failed_reason: string | null;
  spike_at: string | null;
  is_active: boolean;
}

export function toApiDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
}

/**
 * Typed client for the alarm endpoints. The device-side endpoints
 * (meter-disconnections/ingest/ and temp/dispatch/mail/) are called by
 * gateways, not the dashboard, so they are not exposed here.
 */
@Injectable({ providedIn: 'root' })
export class AlarmApiService {
  private readonly http = inject(HttpClient);
  /** Alarm endpoints live on their own server (see environment.alarmApiUrl). */
  private readonly baseUrl = environment.alarmApiUrl;

  private authOptions() {
    const token = localStorage.getItem('token');
    return {
      headers: new HttpHeaders({
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: 'Token ' + token,
      }),
    };
  }

  /** Site alarm page: totals and one line per active alarm type. */
  siteAlarmList(siteId: number): Observable<SiteAlarmList> {
    return this.http.post<SiteAlarmList>(this.baseUrl + 'alarmList/', { siteId }, this.authOptions());
  }

  /** Active rows of one alarm type on a site, newest first. */
  siteAlarmDetail(siteId: number, alarmType: number): Observable<SiteAlarmDetail[]> {
    return this.http
      .post<{ data: SiteAlarmDetail[] }>(this.baseUrl + 'alarmListDetail/', { siteId, alarm_type: alarmType }, this.authOptions())
      .pipe(map(r => r?.data ?? []));
  }

  /** Customer page: open alarms per site of a customer (customer user id). */
  customerSiteAlarms(customerId: number): Observable<CustomerSiteAlarms[]> {
    return this.http
      .post<{ data: CustomerSiteAlarms[] }>(this.baseUrl + 'alarmListOnCustomerPage/', { id: customerId }, this.authOptions())
      .pipe(map(r => r?.data ?? []));
  }

  /** Customer page chart: open alarms per type over the customer's sites. */
  customerAlarmGraph(customerId: number): Observable<CustomerAlarmGraph> {
    return this.http.post<CustomerAlarmGraph>(this.baseUrl + 'getCustAlarmGraph/', { id: customerId }, this.authOptions());
  }

  /**
   * Consumption spike spread (Super_Admin): preview the spike hours of a site on a day,
   * or spread them when ``apply`` is true (``legs`` limits it to those aisles).
   * Errors come back as HTTP 400 with ``{error}``.
   */
  consumptionSpikeSpread(siteId: number, day: Date, legs?: string[], apply = false): Observable<ConsumptionSpikeSpreadResult> {
    const body: Record<string, unknown> = { site_id: siteId, day: toApiDate(day), apply };
    if (legs?.length) body['legs'] = legs;
    return this.http.post<ConsumptionSpikeSpreadResult>(this.baseUrl + 'consumptionSpikeSpread/', body, this.authOptions());
  }

  /** Undo an applied spread within 5 days (restores the spike hour and the gap hours). */
  undoSpikeSpread(spreadId: number): Observable<SpikeSpreadUndoResult> {
    return this.http.post<SpikeSpreadUndoResult>(this.baseUrl + 'consumptionSpikeSpread/', { undo: spreadId }, this.authOptions());
  }

  /** Spreads of a site whose spike hour is between two days (at most 92 days), with their hours. */
  spreadHistory(siteId: number, from: Date, to: Date): Observable<SpreadHistory> {
    return this.http.post<SpreadHistory>(this.baseUrl + 'consumptionSpikeSpread/',
      { site_id: siteId, history: true, from: toApiDate(from), to: toApiDate(to) }, this.authOptions());
  }

  /** Current sync / recovery state of every aisle and power source of a site (Super_Admin). */
  syncStatus(siteId: number): Observable<SyncStatus> {
    const params = new HttpParams().set('site_id', String(siteId));
    return this.http.get<SyncStatus>(this.baseUrl + 'syncStatus/', { ...this.authOptions(), params });
  }

  /** Recovery requests of a site, newest first, paged; filter by status / recovery_type (Super_Admin). */
  recoveryHistory(siteId: number, query: { status?: string; recovery_type?: string; limit?: number; offset?: number } = {}):
      Observable<Page<RecoveryRequest>> {
    let params = new HttpParams().set('site_id', String(siteId));
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    }
    return this.http.get<Page<RecoveryRequest>>(this.baseUrl + 'recoveryHistory/', { ...this.authOptions(), params });
  }

  /** Alarm settings of a site, every alarm type (Super_Admin). */
  alarmSettings(siteId: number): Observable<AlarmSettings> {
    const params = new HttpParams().set('site_id', String(siteId));
    return this.http.get<AlarmSettings>(this.baseUrl + 'alarmSettings/', { ...this.authOptions(), params });
  }

  /** Save one alarm type's setting; returns the site's settings. Errors: HTTP 400 with {msg}. */
  saveAlarmSetting(siteId: number, change: AlarmSettingChange): Observable<AlarmSettings> {
    return this.http.post<AlarmSettings>(this.baseUrl + 'alarmSettings/', { site_id: siteId, ...change }, this.authOptions());
  }

  /** Alarm limits of a site's aisles after going live (Super_Admin). */
  alarmLimits(siteId: number): Observable<AlarmLimits> {
    const params = new HttpParams().set('site_id', String(siteId));
    return this.http.get<AlarmLimits>(this.baseUrl + 'alarmLimits/', { ...this.authOptions(), params });
  }

  /** One change to the alarm limits; returns the site's limits. Errors: HTTP 400 with {msg}. */
  changeAlarmLimits(siteId: number, change: AlarmLimitChange): Observable<AlarmLimits> {
    return this.http.post<AlarmLimits>(this.baseUrl + 'alarmLimits/', { site_id: siteId, ...change }, this.authOptions());
  }

  /** Lights of every aisle of a site and the max units they allow (Super_Admin). */
  aisleLights(siteId: number): Observable<AisleLights> {
    const params = new HttpParams().set('site_id', String(siteId));
    return this.http.get<AisleLights>(this.baseUrl + 'aisleLights/', { ...this.authOptions(), params });
  }

  /** Replace one aisle's light groups ([] removes them). Errors: HTTP 400 with {msg}. */
  saveAisleLights(siteId: number, aisleId: number, groups: LightGroup[]): Observable<AisleLights> {
    const body = { site_id: siteId, aisle_id: aisleId,
                   groups: groups.map(g => ({ label: g.label, watt: g.watt, count: g.count })) };
    return this.http.post<AisleLights>(this.baseUrl + 'aisleLights/', body, this.authOptions());
  }

  /** Set the buffer % for other loads on top of the lights. */
  saveLightBuffer(siteId: number, bufferPercent: number): Observable<AisleLights> {
    return this.http.post<AisleLights>(this.baseUrl + 'aisleLights/', { site_id: siteId, buffer_percent: bufferPercent },
                                       this.authOptions());
  }

  /** Super admin: active issues of every live site (last 30 days), grouped by customer. */
  allAlarmsByCustomer(): Observable<CustomerAlarmGroup[]> {
    return this.http
      .post<{ data: CustomerAlarmGroup[] }>(this.baseUrl + 'alarmTypeApi/', {}, this.authOptions())
      .pipe(map(r => (r?.data ?? []).filter(g => g && typeof g === 'object' && Array.isArray(g.alarm_list))));
  }

  /** Super admin: active issue counts, one list per customer. */
  alarmCounts(): Observable<AlarmCount[][]> {
    return this.http
      .post<{ data: AlarmCount[][] }>(this.baseUrl + 'alarmapi/', {}, this.authOptions())
      .pipe(map(r => (r?.data ?? []).filter(Array.isArray)));
  }

  /** Super admin snapshot tiles. Dates default to the current month on the server. */
  superAdminSnapshot(userId: number, start?: Date, end?: Date): Observable<SuperAdminSnapshot> {
    const body: Record<string, unknown> = { user_id: userId };
    if (start) body['start_date'] = toApiDate(start);
    if (end) body['end_date'] = toApiDate(end);
    return this.http.post<SuperAdminSnapshot>(this.baseUrl + 'snapshot/', body, this.authOptions());
  }

  /** Active High / Low Consumption alarms of a site. */
  consumptionAlarms(siteId: number, start?: Date, end?: Date): Observable<ConsumptionAlarm[]> {
    const body: Record<string, unknown> = { site_id: siteId };
    if (start) body['start_date'] = toApiDate(start);
    if (end) body['end_date'] = toApiDate(end);
    return this.http
      .post<{ data: ConsumptionAlarm[] }>(this.baseUrl + 'consumptionAlarms/', body, this.authOptions())
      .pipe(map(r => r?.data ?? []));
  }

  /** Gateway list with health (online / offline / Gateway Service issue). Super Admin only (token). */
  gatewayStatus(limit = 100, offset = 0): Observable<Page<GatewayStatus>> {
    const params = new HttpParams().set('limit', limit).set('offset', offset);
    // Super Admin only since 21 Nov: send the token like the other alarm calls.
    return this.http.get<Page<GatewayStatus>>(this.baseUrl + 'gateway-status/', { ...this.authOptions(), params });
  }

  /** Meter disconnect / reconnect events (input of alarm 14). */
  meterDisconnections(query: MeterDisconnectionQuery): Observable<Page<MeterDisconnection>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    }
    return this.http.get<Page<MeterDisconnection>>(this.baseUrl + 'meter-disconnections/', { ...this.authOptions(), params });
  }
}

/**
 * The API mixes "YYYY-MM-DD HH:mm:ss" and ISO timestamps. Normalise to ISO so
 * the DatePipe parses both the same way in every browser.
 */
export function apiDate(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.includes('T') ? value : value.replace(' ', 'T');
}
