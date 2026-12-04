import { randomUUID } from 'node:crypto';

export interface EvalForgeOptions {
  apiKey: string;
  baseUrl?: string;           // default http://localhost:3000
  flushIntervalMs?: number;   // default 2000
  maxBatchSize?: number;      // default 50 (the API accepts at most 100)
  maxQueueSize?: number;      // default 1000: oldest events are dropped beyond this
  maxRetries?: number;        // default 3
  retryBaseDelayMs?: number;  // default 500
  onError?: (err: Error) => void;
}

export interface TrackInput {
  name: string;
  traceId?: string;
  model?: string;
  provider?: string;
  input?: string;
  output?: string;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  costUsd?: number;
  status?: 'ok' | 'error';
  error?: string;
  startedAt?: Date;
  metadata?: Record<string, unknown>;
}

export type TraceOptions<T> = Omit<
  TrackInput,
  'name' | 'status' | 'error' | 'latencyMs' | 'startedAt'
> & {
  /** Pull output, tokens, cost, ... out of the result of your LLM call. */
  extract?: (result: T) => Partial<TrackInput>;
};

interface WireEvent {
  eventId: string;
  traceId: string;
  name: string;
  model?: string;
  provider?: string;
  input?: string;
  output?: string;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  costUsd?: number;
  status: 'ok' | 'error';
  error?: string;
  startedAt: string;
  metadata?: Record<string, unknown>;
}

// These mirror the limits of POST /v1/ingest/events. One oversized field would
// make the API reject the WHOLE batch, so the SDK trims instead.
const LIMITS = { id: 100, name: 200, short: 100, text: 5000, error: 2000 };

const cut = (v: string | undefined, max: number) =>
  v === undefined ? undefined : v.length > max ? v.slice(0, max) : v;
const num = (v: number | undefined) =>
  v === undefined || !Number.isFinite(v) ? undefined : Math.max(0, v);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

export class EvalForge {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxBatchSize: number;
  private readonly maxQueueSize: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly onError?: (err: Error) => void;

  private queue: WireEvent[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private flushing: Promise<void> | null = null;
  private closed = false;

  constructor(options: EvalForgeOptions) {
    if (!options.apiKey) throw new Error('EvalForge: apiKey is required');
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
    this.maxBatchSize = Math.min(options.maxBatchSize ?? 50, 100);
    this.maxQueueSize = options.maxQueueSize ?? 1000;
    this.maxRetries = options.maxRetries ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 500;
    this.onError = options.onError;

    this.timer = setInterval(() => void this.flush(), options.flushIntervalMs ?? 2000);
    this.timer.unref?.(); // the timer alone must not keep the process alive
  }

  /** Record one event. Returns its eventId. Never throws. */
  track(input: TrackInput): string {
    if (this.closed) return '';
    const eventId = randomUUID();

    let metadata = input.metadata;
    if (metadata) {
      try {
        JSON.stringify(metadata);
      } catch {
        metadata = undefined; // e.g. circular object: drop it instead of failing
      }
    }

    const event: WireEvent = {
      eventId,
      traceId: cut(input.traceId, LIMITS.id) ?? randomUUID(),
      name: cut(input.name, LIMITS.name) ?? 'unnamed',
      model: cut(input.model, LIMITS.short),
      provider: cut(input.provider, LIMITS.short),
      input: cut(input.input, LIMITS.text),
      output: cut(input.output, LIMITS.text),
      promptTokens: num(input.promptTokens),
      completionTokens: num(input.completionTokens),
      latencyMs: num(input.latencyMs),
      costUsd: num(input.costUsd),
      status: input.status ?? 'ok',
      error: cut(input.error, LIMITS.error),
      startedAt: (input.startedAt ?? new Date()).toISOString(),
      metadata,
    };

    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
      this.report(new Error('EvalForge: queue full, dropped the oldest event'));
    }
    this.queue.push(event);
    if (this.queue.length >= this.maxBatchSize) void this.flush();
    return eventId;
  }

  /** Time an async call, record it, and return its result. Re-throws its errors. */
  async trace<T>(name: string, fn: () => Promise<T>, options: TraceOptions<T> = {}): Promise<T> {
    const { extract, ...base } = options;
    const startedAt = new Date();
    const t0 = performance.now();

    let result: T;
    try {
      result = await fn();
    } catch (err) {
      this.track({
        ...base,
        name,
        status: 'error',
        error: toError(err).message,
        latencyMs: Math.round(performance.now() - t0),
        startedAt,
      });
      throw err; // the developer's own error is never swallowed
    }

    let extra: Partial<TrackInput> = {};
    if (extract) {
      try {
        extra = extract(result);
      } catch (e) {
        this.report(toError(e));
      }
    }
    this.track({
      ...base,
      ...extra,
      name,
      status: 'ok',
      latencyMs: Math.round(performance.now() - t0),
      startedAt,
    });
    return result;
  }

  /** Send everything that is queued now. Concurrent callers share one run. */
  flush(): Promise<void> {
    if (!this.flushing) {
      this.flushing = this.drain().finally(() => {
        this.flushing = null;
      });
    }
    return this.flushing;
  }

  /** Call this before your process exits so the last events are sent. */
  async shutdown(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, this.maxBatchSize);
      await this.send(batch);
    }
  }

  private async send(batch: WireEvent[]): Promise<void> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const res = await fetch(`${this.baseUrl}/v1/ingest/events`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': this.apiKey },
          body: JSON.stringify({ events: batch }),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return;

        // 4xx (except 429) means the request itself is wrong: retrying can't help.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          this.report(new Error(`EvalForge: batch rejected with status ${res.status}`));
          return;
        }
        lastError = new Error(`EvalForge: server answered ${res.status}`);
      } catch (e) {
        lastError = toError(e); // network error or timeout
      }

      if (attempt < this.maxRetries) {
        const delay = Math.min(30_000, this.retryBaseDelayMs * 2 ** attempt);
        await sleep(delay + Math.random() * delay * 0.25); // jitter
      }
    }
    this.report(new Error(`EvalForge: gave up after retries (${lastError?.message})`));
  }

  private report(err: Error) {
    try {
      this.onError?.(err);
    } catch {
      // a broken callback must never break the app
    }
  }
}