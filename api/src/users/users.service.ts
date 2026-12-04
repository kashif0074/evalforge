import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { User, type UserDocument } from './user.schema.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private model: Model<UserDocument>) {}

  create(email: string, passwordHash: string) {
    return this.model.create({ email, passwordHash });
  }

  findByEmail(email: string) {
    return this.model.findOne({ email: email.toLowerCase() });
  }

  saveTwoFactorSecret(id: string, secret: string) {
    return this.model.updateOne(
      { _id: id },
      { $set: { twoFactorSecret: secret, twoFactorEnabled: false } },
    );
  }

  enableTwoFactor(id: string) {
    return this.model.updateOne({ _id: id }, { $set: { twoFactorEnabled: true } });
  }

  disableTwoFactor(id: string) {
    return this.model.updateOne(
      { _id: id },
      { $set: { twoFactorEnabled: false }, $unset: { twoFactorSecret: '' } },
    );
  }

  findById(id: string) {
    return this.model.findById(id);
  }
}
