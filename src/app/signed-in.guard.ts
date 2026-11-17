import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

/**
 * Screens that read the signed-in account from localStorage ("account",
 * "token") crash on a fresh browser (e.g. DashboardComponent reads
 * account.UserType) and leave a blank page. Send such visits to the login
 * page instead.
 */
export const signedInGuard: CanActivateFn = () => {
  let signedIn = false;
  try {
    const account = JSON.parse(localStorage.getItem('account') ?? 'null');
    signedIn = !!localStorage.getItem('token') && !!account && typeof account === 'object';
  } catch {
    signedIn = false;
  }
  return signedIn ? true : inject(Router).createUrlTree(['/login']);
};
