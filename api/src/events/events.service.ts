import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { TraceEvent, type TraceEventDocument } from './trace-event.schema.js';
import type { EventDto } from './dto/ingest.dto.js';
import type { ListQueryDto } from './dto/query.dto.js';
import { LiveService } from './live.service.js';

@Injectable()
export class EventsService {
  constructor(
    @InjectModel(TraceEvent.name) private model: Model<TraceEventDocument>,
    private live: LiveService,
  ) {}

  async ingest(ownerId: string, events: EventDto[]) {
    const result = await this.store(ownerId, events);
    if (result.accepted > 0) this.live.publish(ownerId, result.accepted);
    return result;
  }

  private async store(ownerId: string, events: EventDto[]) {
    const docs = events.map(({ model, startedAt, ...rest }) => ({
      ...rest,
      llmModel: model,
      startedAt: new Date(startedAt),
      ownerId,
    }));

    try {
      const inserted = await this.model.insertMany(docs, { ordered: false });
      return { accepted: inserted.length, duplicates: 0 };
    } catch (err: any) {
      // ordered:false keeps inserting the rest; duplicates are reported, not fatal.
      const writeErrors: any[] = err?.writeErrors ?? [];
      const onlyDuplicates =
        writeErrors.length > 0 &&
        writeErrors.every((w) => (w.err?.code ?? w.code) === 11000);
      if (onlyDuplicates) {
        return { accepted: events.length - writeErrors.length, duplicates: writeErrors.length };
      }
      throw err;
    }
  }

  async list(ownerId: string, q: ListQueryDto) {
    const limit = q.limit ?? 50;
    const filter: Record<string, unknown> = { ownerId };
    if (q.status) filter.status = q.status;
    if (q.traceId) filter.traceId = q.traceId;
    if (q.before) filter._id = { $lt: q.before };

    const items = await this.model
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit)
      .select('-__v')
      .lean();

    return {
      items,
      // pass this as ?before=... to get the next page
      nextBefore: items.length === limit ? String(items[items.length - 1]._id) : null,
    };
  }

  async summary(ownerId: string, days = 7) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const match = { $match: { ownerId, startedAt: { $gte: since } } };

    const [totals] = await this.model.aggregate([
      match,
      {
        $group: {
          _id: null,
          calls: { $sum: 1 },
          errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
          promptTokens: { $sum: '$promptTokens' },
          completionTokens: { $sum: '$completionTokens' },
          costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
          avgLatencyMs: { $avg: '$latencyMs' },
          p95: { $percentile: { input: '$latencyMs', p: [0.95], method: 'approximate' } },
        },
      },
    ]);
    const byModel = await this.model.aggregate([
      match,
      {
        $group: {
          _id: { $ifNull: ['$llmModel', 'unknown'] },
          calls: { $sum: 1 },
          errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
          tokens: { $sum: { $add: ['$promptTokens', '$completionTokens'] } },
          costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
          avgLatencyMs: { $avg: '$latencyMs' },
        },
      },
      { $sort: { calls: -1 } },
      { $limit: 20 },
    ]);

    const calls = totals?.calls ?? 0;
    const errors = totals?.errors ?? 0;
    return {
      days,
      calls,
      errors,
      errorRate: calls ? errors / calls : 0,
      promptTokens: totals?.promptTokens ?? 0,
      completionTokens: totals?.completionTokens ?? 0,
      costUsd: totals?.costUsd ?? 0,
      avgLatencyMs: Math.round(totals?.avgLatencyMs ?? 0),
      p95LatencyMs: Math.round(totals?.p95?.[0] ?? 0),
      byModel: byModel.map((m) => ({
        model: m._id,
        calls: m.calls,
        errors: m.errors,
        tokens: m.tokens,
        costUsd: m.costUsd,
        avgLatencyMs: Math.round(m.avgLatencyMs ?? 0),
      })),
    };
  }
}