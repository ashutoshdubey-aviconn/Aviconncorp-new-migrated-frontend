import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { signedInGuard } from './signed-in.guard';

describe('signedInGuard', () => {
  const run = () => TestBed.runInInjectionContext(() => signedInGuard({} as any, {} as any));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    localStorage.removeItem('token');
    localStorage.removeItem('account');
  });

  afterEach(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('account');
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
