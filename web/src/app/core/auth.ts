import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs';

interface TokenResponse {
  accessToken: string;
}

const TOKEN_KEY = 'ef_access_token';

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _token = signal<string | null>(this.readToken());

  readonly token = this._token.asReadonly();
  readonly isLoggedIn = computed(() => this._token() !== null);

  register(email: string, password: string) {
    return this.http
      .post<TokenResponse>('/api/auth/register', { email, password })
      .pipe(tap((res) => this.setToken(res.accessToken)));
  }

  login(email: string, password: string) {
    return this.http
      .post<TokenResponse>('/api/auth/login', { email, password })
      .pipe(tap((res) => this.setToken(res.accessToken)));
  }

  logout() {
    this.setToken(null);
    this.router.navigate(['/login']);
  }

  private setToken(token: string | null) {
    this._token.set(token);
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      // storage can be blocked (private mode); the app still works for this session
    }
  }

  private readToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }
}