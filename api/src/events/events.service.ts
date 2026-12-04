import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { TraceEvent, type TraceEventDocument } from './trace-event.schema.js';
import type { EventDto } from './dto/ingest.dto.js';

@Injectable()
export class EventsService {
  constructor(@InjectModel(TraceEvent.name) private model: Model<TraceEventDocument>) {}

  async ingest(ownerId: string, events: EventDto[]) {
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
}