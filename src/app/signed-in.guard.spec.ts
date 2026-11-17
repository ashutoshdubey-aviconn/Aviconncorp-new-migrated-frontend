import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { signedInGuard } from './signed-in.guard';

describe('signedInGuard', () => {
  const run = () => TestBed.runInInjectionContext(() => signedInGuard({} as any, {} as any));

  // Other specs read these keys: keep what was there and put it back after each test.
  let saved: Record<string, string | null>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    saved = { token: localStorage.getItem('token'), account: localStorage.getItem('account') };
    localStorage.removeItem('token');
    localStorage.removeItem('account');
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  });

  it('sends a fresh browser to the login page', () => {
    const result = run();
    expect(result instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/login');
  });

  it('lets a signed-in user through', () => {
    localStorage.setItem('token', 'abc');
    localStorage.setItem('account', JSON.stringify({ UserType: 1 }));
    expect(run()).toBeTrue();
  });

  it('treats a broken account entry as signed out', () => {
    localStorage.setItem('token', 'abc');
    localStorage.setItem('account', '{not json');
    expect(run() instanceof UrlTree).toBeTrue();
  });
});
