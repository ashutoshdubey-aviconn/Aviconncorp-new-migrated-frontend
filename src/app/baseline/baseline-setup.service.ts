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
  warnings: string[];
}

export interface BaselinePlan {
  site_id: number;
  site_name: string;
  sample_from: string;
  sample_to: string;
  effective_from: string;
  aisles: BaselineAisle[];
  site_total: number;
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
  apply: boolean;
}

/**
 * Automatic baseline setup (Super_Admin): POST baselineSetup/ previews the
 * per-aisle averages of chosen sample days and, with apply, sets the
 * baselines, aisles active, site live / baseline date / site manager and
 * backfills daily and hourly baseline and saving. Backend spec:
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
