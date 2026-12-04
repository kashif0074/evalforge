import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type ApiKeyDocument = HydratedDocument<ApiKey>;

@Schema({ timestamps: true })
export class ApiKey {
  @Prop({ required: true, index: true })
  ownerId: string;

  @Prop({ required: true })
  name: string;

  // First characters of the key, shown in the UI so users can tell keys apart.
  @Prop({ required: true })
  prefix: string;

  // Only the hash is stored. The real key cannot be recovered.
  @Prop({ required: true, unique: true })
  keyHash: string;

  @Prop({ default: false })
  revoked: boolean;

  @Prop()
  lastUsedAt?: Date;
}

export const ApiKeySchema = SchemaFactory.createForClass(ApiKey);