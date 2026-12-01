import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { Auth } from './auth';

// These never get a token attached and never trigger a refresh.
const PUBLIC_URLS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);

  const isApi = req.url.startsWith('/api/');
  const isPublic = PUBLIC_URLS.some((url) => req.url.startsWith(url));

  const withToken = (r: HttpRequest<unknown>) => {
    const token = auth.token();
    return token ? r.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : r;
  };

  if (!isApi || isPublic) return next(req);

  return next(withToken(req)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401) return throwError(() => err);

      if (!auth.hasRefreshToken()) {
        auth.logout();
        return throwError(() => err);
      }

      return auth.refresh().pipe(
        // if the refresh itself fails, the session is over
        catchError((refreshErr) => {
          auth.logout();
          return throwError(() => refreshErr);
        }),
        // otherwise retry the original request with the new token
        switchMap(() => next(withToken(req))),
      );
    }),
  );
};