import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { forkJoin } from 'rxjs';
import { EventsApi, type Summary, type TraceEventItem } from '../../core/events-api';

@Component({
  selector: 'app-dashboard',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, PercentPipe],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private api = inject(EventsApi);

  readonly ranges = [7, 30];
  days = signal(7);
  errorsOnly = signal(false);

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
}