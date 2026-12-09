import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type TestCaseDocument = HydratedDocument<TestCase>;

@Schema({ timestamps: true })
export class TestCase {
  @Prop({ required: true }) ownerId: string;
  @Prop({ required: true }) datasetId: string;
  @Prop({ required: true }) input: string;
  @Prop() expected?: string;                                // reference answer
  @Prop({ type: [String], default: [] }) context: string[]; // source passages, for RAG checks
  @Prop({ type: [String], default: [] }) tags: string[];
  @Prop({ type: Object }) metadata?: Record<string, unknown>;
}

export const TestCaseSchema = SchemaFactory.createForClass(TestCase);
// Fast "cases of this dataset, in order" paging.
TestCaseSchema.index({ ownerId: 1, datasetId: 1, _id: 1 });