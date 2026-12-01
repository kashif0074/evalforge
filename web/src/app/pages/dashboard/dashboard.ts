import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { JsonPipe } from '@angular/common';

@Component({
  selector: 'app-dashboard',
  imports: [JsonPipe],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private http = inject(HttpClient);
  health = signal<unknown>('loading...');
  me = signal<unknown>('loading...');

  constructor() {
    this.http.get('/api/health').subscribe({
      next: (res) => this.health.set(res),
      error: (e) => this.health.set('error ' + e.status),
    });
    this.http.get('/api/auth/me').subscribe({
      next: (res) => this.me.set(res),
      error: (e) => this.me.set('error ' + e.status),
    });
  }
}