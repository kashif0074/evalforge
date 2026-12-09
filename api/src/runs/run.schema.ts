import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import type { EvaluatorConfig } from './evaluators.js';

export type RunDocument = HydratedDocument<Run>;

@Schema({ timestamps: true })
export class Run {
  @Prop({ required: true }) ownerId: string;
  @Prop({ required: true }) datasetId: string;
  @Prop({ required: true }) datasetName: string; // snapshot, survives dataset deletion
  @Prop({ required: true }) name: string;
  @Prop({ type: [Object], default: [] }) evaluators: EvaluatorConfig[];
  @Prop({ required: true }) total: number; // number of cases when the run started
  @Prop({ default: 'running' }) status: string; // running | completed
  @Prop() completedAt?: Date;
  createdAt?: Date;
}

export const RunSchema = SchemaFactory.createForClass(Run);
RunSchema.index({ ownerId: 1, createdAt: -1 });