import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CurrencyPipe, DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { EventsApi, type Summary, type TraceEventItem } from '../../core/events-api';

@Component({
  selector: 'app-dashboard',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, PercentPipe],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private api = inject(EventsApi);
  private http = inject(HttpClient);
  private destroyRef = inject(DestroyRef);

  readonly ranges = [7, 30];
  days = signal(7);
  errorsOnly = signal(false);
  live = signal<'connecting' | 'live' | 'offline'>('connecting');
  private source?: EventSource;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private retryDelay = 1000;
  private connectedBefore = false;
  private stopped = false;

  summary = signal<Summary | null>(null);
  events = signal<TraceEventItem[]>([]);
  nextBefore = signal<string | null>(null);

  loading = signal(true);
  loadingMore = signal(false);
  error = signal('');

  totalTokens = computed(() => {
    const s = this.summary();
    return s ? s.promptTokens + s.completionTokens : 0;
  });

  constructor() {
    this.reload();
    this.connectLive();
    this.destroyRef.onDestroy(() => this.stopLive());
  }

  setDays(days: number) {
    this.days.set(days);
    this.reload();
  }

  toggleErrors() {
    this.errorsOnly.update((v) => !v);
    this.reload();
  }

  reload() {
    this.loading.set(true);
    this.error.set('');

    forkJoin({
      summary: this.api.summary(this.days()),
      page: this.api.list({ limit: 20, status: this.errorsOnly() ? 'error' : undefined }),
    }).subscribe({
      next: ({ summary, page }) => {
        this.summary.set(summary);
        this.events.set(page.items);
        this.nextBefore.set(page.nextBefore);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load your data. Please try again.');
        this.loading.set(false);
      },
    });
  }

  loadMore() {
    const before = this.nextBefore();
    if (!before || this.loadingMore()) return;
    this.loadingMore.set(true);

    this.api
      .list({ limit: 20, before, status: this.errorsOnly() ? 'error' : undefined })
      .subscribe({
        next: (page) => {
          this.events.update((list) => [...list, ...page.items]);
          this.nextBefore.set(page.nextBefore);
          this.loadingMore.set(false);
        },
        error: () => {
          this.error.set('Could not load more events.');
          this.loadingMore.set(false);
        },
      });
  }

  private connectLive() {
    if (this.stopped) return;
    this.live.set('connecting');
    this.http.post<{ ticket: string }>('/api/events/stream-ticket', {}).subscribe({
      next: ({ ticket }) => this.openStream(ticket),
      error: () => this.scheduleReconnect(),
    });
  }

  private openStream(ticket: string) {
    if (this.stopped) return;
    const source = new EventSource(`/api/events/stream?ticket=${encodeURIComponent(ticket)}`);
    this.source = source;

    source.addEventListener('ready', () => {
      this.live.set('live');
      this.retryDelay = 1000;
      if (this.connectedBefore) this.scheduleRefresh();
      this.connectedBefore = true;
    });
    source.onmessage = () => this.scheduleRefresh();
    source.onerror = () => {
      source.close();
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    this.live.set('offline');
    this.retryTimer = setTimeout(() => this.connectLive(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 30_000);
  }

  private scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refreshQuietly(), 500);
  }

  private refreshQuietly() {
    const keepList = this.events().length > 20;
    forkJoin({
      summary: this.api.summary(this.days()),
      page: keepList
        ? of(null)
        : this.api.list({ limit: 20, status: this.errorsOnly() ? 'error' : undefined }),
    }).subscribe({
      next: ({ summary, page }) => {
        this.summary.set(summary);
        if (page) {
          this.events.set(page.items);
          this.nextBefore.set(page.nextBefore);
        }
      },
      error: () => {},
    });
  }

  private stopLive() {
    this.stopped = true;
    this.source?.close();
    clearTimeout(this.retryTimer);
    clearTimeout(this.refreshTimer);
  }
}