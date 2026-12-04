import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type TraceEventDocument = HydratedDocument<TraceEvent>;

@Schema({ timestamps: true })
export class TraceEvent {
  @Prop({ required: true }) ownerId: string;
  @Prop({ required: true }) eventId: string;            // client-generated, used for idempotency
  @Prop({ required: true, index: true }) traceId: string; // groups steps of one run
  @Prop({ required: true }) name: string;
  @Prop() llmModel?: string;                             // not "model": that is reserved in Mongoose
  @Prop() provider?: string;
  @Prop() input?: string;
  @Prop() output?: string;
  @Prop({ default: 0 }) promptTokens: number;
  @Prop({ default: 0 }) completionTokens: number;
  @Prop({ default: 0 }) latencyMs: number;
  @Prop() costUsd?: number;
  @Prop({ default: 'ok' }) status: string;
  @Prop() error?: string;
  @Prop({ required: true }) startedAt: Date;
  @Prop({ type: Object }) metadata?: Record<string, unknown>;
}

export const TraceEventSchema = SchemaFactory.createForClass(TraceEvent);

// Same event sent twice for the same owner is rejected by the database.
TraceEventSchema.index({ ownerId: 1, eventId: 1 }, { unique: true });
// Fast "latest events for this owner" queries.
TraceEventSchema.index({ ownerId: 1, startedAt: -1 });