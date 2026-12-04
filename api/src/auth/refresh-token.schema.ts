import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type RefreshTokenDocument = HydratedDocument<RefreshToken>;

@Schema({ timestamps: true })
export class RefreshToken {
  @Prop({ required: true, index: true })
  userId: string;

  // All tokens from one login share a familyId, so we can revoke the whole chain.
  @Prop({ required: true, index: true })
  familyId: string;

  @Prop({ required: true, unique: true })
  tokenHash: string;

  @Prop({ default: false })
  used: boolean;

  // MongoDB deletes the document automatically after this date (TTL index).
  @Prop({ required: true, index: { expireAfterSeconds: 0 } })
  expiresAt: Date;
}

export const RefreshTokenSchema = SchemaFactory.createForClass(RefreshToken);