import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import { DataService } from './data.service';

describe('DataService', () => {
  let service: DataService;
  let originalPath: string;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    service = TestBed.inject(DataService);
    originalPath = window.location.pathname;
    history.replaceState(null, '', '/dashboard');
    localStorage.removeItem('siteId');
    localStorage.removeItem('baseline');
  });

  afterEach(() => {
    history.replaceState(null, '', originalPath);
    localStorage.removeItem('siteId');
    localStorage.removeItem('baseline');
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('opens a new page at its top, but not when the same page is set again', fakeAsync(() => {
    const scroll = spyOn(window, 'scrollTo');
    service.changeMessage('customer');
    tick();
    expect(scroll).toHaveBeenCalledTimes(1);
    service.changeMessage('customer');
    tick();
    expect(scroll).toHaveBeenCalledTimes(1);
    service.changeMessage('energy_saving');
    tick();
    expect(scroll).toHaveBeenCalledTimes(2);
  }));

  it('records each dashboard page in the browser history with its page keys', fakeAsync(() => {
    const before = history.length;
    service.changeMessage('customer');
    tick();
    expect(history.state.avcPage.page).toBe('customer');

    service.changeMessage('energy_saving');
    localStorage.setItem('siteId', '195');   // set after changeMessage, as the pages do
    tick();
    expect(history.length).toBe(before + 1);
    expect(history.state.avcPage.page).toBe('energy_saving');
    expect(history.state.avcPage.keys.siteId).toBe('195');
  }));

  it('restores the page and its keys on Back (popstate)', fakeAsync(() => {
    let page = '';
    service.currentMessage.subscribe(p => page = p);
    localStorage.setItem('siteId', '195');
    const siteState = { avcPage: { page: 'energy_saving', keys: { siteId: '195' } } };
    localStorage.setItem('baseline', 'true');   // Baseline page key, not in the site entry
    localStorage.setItem('siteId', '200');
    const token = localStorage.getItem('token');
    localStorage.setItem('token', 'test-token');

    window.dispatchEvent(new PopStateEvent('popstate', { state: siteState }));
    expect(page).toBe('energy_saving');
    expect(localStorage.getItem('siteId')).toBe('195');
    expect(localStorage.getItem('baseline')).toBeNull();
    expect(localStorage.getItem('token')).toBe('test-token');   // login keys untouched
    token === null ? localStorage.removeItem('token') : localStorage.setItem('token', token);
  }));

  it('does not record pages outside /dashboard (e.g. login)', fakeAsync(() => {
    history.replaceState(null, '', '/login');
    service.changeMessage('superadmin');
    tick();
    expect(history.state?.avcPage).toBeUndefined();
  }));
});
