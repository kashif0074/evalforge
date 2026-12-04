import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

export interface ModelStat {
  model: string;
  calls: number;
  errors: number;
  tokens: number;
  costUsd: number;
  avgLatencyMs: number;
}

export interface Summary {
  days: number;
  calls: number;
  errors: number;
  errorRate: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  byModel: ModelStat[];
}

export interface TraceEventItem {
  _id: string;
  eventId: string;
  traceId: string;
  name: string;
  llmModel?: string;
  provider?: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  costUsd?: number;
  status: 'ok' | 'error';
  error?: string;
  startedAt: string;
}

export interface EventPage {
  items: TraceEventItem[];
  nextBefore: string | null;
}

@Injectable({ providedIn: 'root' })
export class EventsApi {
  private http = inject(HttpClient);

  summary(days: number) {
    return this.http.get<Summary>('/api/events/summary', { params: { days } });
  }

  list(opts: { limit?: number; before?: string | null; status?: string }) {
    let params = new HttpParams().set('limit', opts.limit ?? 20);
    if (opts.before) params = params.set('before', opts.before);
    if (opts.status) params = params.set('status', opts.status);
    return this.http.get<EventPage>('/api/events', { params });
  }
}