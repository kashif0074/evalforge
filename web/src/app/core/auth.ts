import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, of, share, tap } from 'rxjs';

interface TokenResponse {
  accessToken: string;
  refreshToken: string;
}

const ACCESS_KEY = 'ef_access_token';
const REFRESH_KEY = 'ef_refresh_token';

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _token = signal<string | null>(this.read(ACCESS_KEY));
  private refreshToken: string | null = this.read(REFRESH_KEY);
  private refreshInFlight$: Observable<TokenResponse> | null = null;

  readonly token = this._token.asReadonly();
  readonly isLoggedIn = computed(() => this._token() !== null);

  hasRefreshToken() {
    return this.refreshToken !== null;
  }

  register(email: string, password: string) {
    return this.http
      .post<TokenResponse>('/api/auth/register', { email, password })
      .pipe(tap((res) => this.setTokens(res)));
  }

  login(email: string, password: string, otp?: string) {
    return this.http
      .post<TokenResponse>('/api/auth/login', {
        email,
        password,
        ...(otp ? { otp } : {}),
      })
      .pipe(tap((res) => this.setTokens(res)));
  }

  /** All callers share ONE refresh request at a time. */
  refresh(): Observable<TokenResponse> {
    if (!this.refreshInFlight$) {
      this.refreshInFlight$ = this.http
        .post<TokenResponse>('/api/auth/refresh', { refreshToken: this.refreshToken })
        .pipe(
          tap((res) => this.setTokens(res)),
          finalize(() => (this.refreshInFlight$ = null)),
          share(),
        );
    }
    return this.refreshInFlight$;
  }

  logout() {
    const rt = this.refreshToken;
    this.clear();
    if (rt) {
      // best effort: tell the server to revoke the session
      this.http
        .post('/api/auth/logout', { refreshToken: rt })
        .pipe(catchError(() => of(null)))
        .subscribe();
    }
    this.router.navigate(['/login']);
  }

  private setTokens(res: TokenResponse) {
    this._token.set(res.accessToken);
    this.refreshToken = res.refreshToken;
    this.write(ACCESS_KEY, res.accessToken);
    this.write(REFRESH_KEY, res.refreshToken);
  }

  private clear() {
    this._token.set(null);
    this.refreshToken = null;
    this.write(ACCESS_KEY, null);
    this.write(REFRESH_KEY, null);
  }

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string | null) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      // storage can be blocked; the app still works for this session
    }
  }
}