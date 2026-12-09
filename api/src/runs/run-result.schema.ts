import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import type { Score } from './evaluators.js';

export type RunResultDocument = HydratedDocument<RunResult>;

@Schema({ timestamps: true })
export class RunResult {
  @Prop({ required: true }) ownerId: string;
  @Prop({ required: true }) runId: string;
  @Prop({ required: true }) caseId: string;
  // snapshots, so a run stays readable after its cases are edited or deleted
  @Prop({ required: true }) input: string;
  @Prop() expected?: string;
  @Prop({ default: '' }) output: string;
  @Prop() error?: string;
  @Prop() latencyMs?: number;
  @Prop({ type: [Object], default: [] }) scores: Score[];
  @Prop({ required: true }) passed: boolean;
  @Prop({ required: true }) errored: boolean;
}

export const RunResultSchema = SchemaFactory.createForClass(RunResult);
// The database guarantees one result per case per run (this makes retries safe).
RunResultSchema.index({ runId: 1, caseId: 1 }, { unique: true });
// Fast "results of this run, in order" paging.
RunResultSchema.index({ ownerId: 1, runId: 1, _id: 1 });