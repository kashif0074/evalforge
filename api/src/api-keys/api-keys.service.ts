import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { randomBytes } from 'crypto';
import { ApiKey, type ApiKeyDocument } from './api-key.schema.js';
import { sha256 } from '../common/hash.js';

@Injectable()
export class ApiKeysService {
  constructor(@InjectModel(ApiKey.name) private model: Model<ApiKeyDocument>) {}

  async create(ownerId: string, name: string) {
    const raw = `ef_live_${randomBytes(24).toString('base64url')}`;
    const doc = await this.model.create({
      ownerId,
      name,
      prefix: raw.slice(0, 12),
      keyHash: sha256(raw),
    });
    // The raw key is returned ONCE. It is never stored and can't be shown again.
    return { id: doc.id, name: doc.name, prefix: doc.prefix, key: raw };
  }

  list(ownerId: string) {
    return this.model.find({ ownerId }).select('-keyHash').sort({ createdAt: -1 });
  }

  async revoke(ownerId: string, id: string) {
    // The ownerId filter stops users from revoking other people's keys.
    if (!/^[a-f\d]{24}$/i.test(id)) throw new NotFoundException();
    const res = await this.model.updateOne({ _id: id, ownerId }, { revoked: true });
    if (!res.matchedCount) throw new NotFoundException();
    return { revoked: true };
  }

  /** Used by the guard: finds an active key by its hash and records usage. */
  validate(raw: string) {
    return this.model.findOneAndUpdate(
      { keyHash: sha256(raw), revoked: false },
      { lastUsedAt: new Date() },
    );
  }
}