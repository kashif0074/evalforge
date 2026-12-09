import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type DatasetDocument = HydratedDocument<Dataset>;

@Schema({ timestamps: true })
export class Dataset {
  @Prop({ required: true, index: true }) ownerId: string;
  @Prop({ required: true }) name: string;
  @Prop() description?: string;
  createdAt?: Date; // filled in by Mongoose (timestamps: true)
}

export const DatasetSchema = SchemaFactory.createForClass(Dataset);
// One dataset name per owner.
DatasetSchema.index({ ownerId: 1, name: 1 }, { unique: true });