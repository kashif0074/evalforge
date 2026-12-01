import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Auth } from './auth';

const PUBLIC_URLS = ['/api/auth/login', '/api/auth/register'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);

  const isApi = req.url.startsWith('/api/');
  const isPublic = PUBLIC_URLS.some((url) => req.url.startsWith(url));
  const token = auth.token();

  // Attach the token only to our own API, never to third-party URLs.
  const request =
    isApi && !isPublic && token
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && isApi && !isPublic) {
        auth.logout(); // token expired or invalid
      }
      return throwError(() => err);
    }),
  );
};