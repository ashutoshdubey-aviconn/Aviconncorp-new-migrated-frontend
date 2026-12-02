import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

/** One aisle of the baseline plan. Day keys and dates are YYYY/MM/DD. */
export interface BaselineAisle {
  leg_id: string;
  aisle_name: string;
  is_active: boolean;
  /** kWh per sample day; null = no usable data that day. */
  days: Record<string, number | null>;
  average: number | null;
  override: number | null;
  baseline: number | null;
  /** Hours the daily baseline is spread over: 24 for EL aisles, else the NL operation hours. */
  hours?: number;
  /** baseline / hours (kWh per hour). */
  hourly_baseline?: number | null;
  /** Physical site holding this aisle's readings and baselines (differs on merged sites). */
  data_site_id?: number;
  data_site_name?: string;
  /** Lights of the aisle (sent with the request, else saved) and the units they allow (2026-12-02). */
  lights?: BaselineLights;
  warnings: string[];
}

/** One group of identical lights, e.g. 40 x 20 W. */
export interface BaselineLightGroup {
  label: string;
  watt: number;
  count: number;
}

export interface BaselineLights {
  groups: BaselineLightGroup[];
  /** true: sent with this request (saved on Set baseline). */
  changed: boolean;
  lights: number;
  connected_kw: number;
  expected_daily_kwh: number | null;
  max_daily_kwh: number | null;
  max_hourly_kwh: number | null;
}

/** Site NL operation hours; start / end are HH:MM (null = not set). */
export interface OperationHours {
  hours: number | null;
  start: string | null;
  end: string | null;
}

export interface BaselinePlan {
  site_id: number;
  site_name: string;
  sample_from: string;
  sample_to: string;
  effective_from: string;
  aisles: BaselineAisle[];
  site_total: number;
  /** The site's operation hours now, and the new ones sent with this request (null = keep). */
  operation_hours?: { current: OperationHours; new: OperationHours | null; site_ids?: number[] };
  /** Information shown before Set baseline (merged-site data, hours that also change other aisles). */
  notes?: string[];
  /** Buffer % for other loads on top of the lights: the site's now, and the one sent (null = keep). */
  light_buffer_percent?: { current: number; new: number | null };
  /** Site settings now and the ones sent (null = keep): customer visibility and live date (YYYY/MM/DD). */
  site_settings?: {
    current: { is_live: boolean; is_visible: boolean; live_date: string | null };
    new: { is_visible: boolean | null; live_date: string | null };
  };
  /** Block apply until resolved (override a value or change the start date). */
  errors: string[];
}

export interface BaselineSetupResult {
  status: number;
  applied: boolean;
  plan: BaselinePlan;
  result?: {
    baselines: Record<string, 'created' | 'updated' | string>;
    backfill: { daily: number; hourly: number };
    site: Record<string, unknown>;
  };
}

export interface BaselineSetupRequest {
  site_id: number;
  sample_from: string;
  sample_to: string;
  effective_from?: string;
  legs?: string[];
  overrides?: Record<string, number>;
  site_manager?: { name?: string; contact?: string; email?: string };
  /** Optional: set the site's NL operation hours (1-24; start and end together, span = hours). */
  operation_hours?: { hours: number; start?: string; end?: string };
  /** Optional: light groups per leg ([] removes an aisle's lights); aisles not sent keep theirs. */
  lights?: Record<string, BaselineLightGroup[]>;
  /** Optional: buffer % for other loads on top of the lights (0-500). */
  light_buffer_percent?: number;
  /** Optional: customer users see the site (Site.is_visible). */
  site_visible?: boolean;
  /** Optional: saving is counted from this day (YYYY/MM/DD); default kept, else the start date. */
  live_date?: string;
  apply: boolean;
}

/**
 * Automatic baseline setup (Super_Admin): POST baselineSetup/ previews the
 * per-aisle averages of chosen sample days and, with apply, sets the
 * baselines, aisles active, site live / baseline date / site manager /
 * NL operation hours (optional) and backfills daily and hourly baseline and saving. Backend spec:
 * docs/consumption/BASELINE_SETUP_FRONTEND.md in the backend repo. Lives on
 * the same server as the alarm endpoints (environment.alarmApiUrl).
 */
@Injectable({ providedIn: 'root' })
export class BaselineSetupService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.alarmApiUrl;

  setup(body: BaselineSetupRequest): Observable<BaselineSetupResult> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: 'Token ' + localStorage.getItem('token'),
    });
    return this.http.post<BaselineSetupResult>(this.baseUrl + 'baselineSetup/', body, { headers });
  }
}
