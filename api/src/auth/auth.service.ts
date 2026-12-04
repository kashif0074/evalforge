import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { hash, compare } from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { OTP } from 'otplib';
import QRCode from 'qrcode';
import { UsersService } from '../users/users.service.js';
import { RefreshToken, type RefreshTokenDocument } from './refresh-token.schema.js';
import { sha256 } from '../common/hash.js';

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

@Injectable()
export class AuthService {
  private readonly totp = new OTP({ strategy: 'totp' });

  constructor(
    private users: UsersService,
    private jwt: JwtService,
    @InjectModel(RefreshToken.name) private refreshModel: Model<RefreshTokenDocument>,
  ) {}

  async register(email: string, password: string) {
    if (await this.users.findByEmail(email)) {
      throw new ConflictException('Email already registered');
    }
    const user = await this.users.create(email, await hash(password, 12));
    return this.issueTokens(user.id, user.role);
  }

  async login(email: string, password: string, otp?: string) {
    const user = await this.users.findByEmail(email);
    if (!user || !(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.twoFactorEnabled) {
      if (!otp) throw new UnauthorizedException('OTP required');
      if (
        !user.twoFactorSecret ||
        !(await this.totp.verify({ token: otp, secret: user.twoFactorSecret })).valid
      ) {
        throw new BadRequestException('Invalid OTP');
      }
    }

    return this.issueTokens(user.id, user.role);
  }

  async refresh(token: string) {
    const record = await this.refreshModel.findOne({ tokenHash: sha256(token) });
    if (!record || record.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (record.used) {
      // An already-used token came back: assume it was stolen and kill the whole session.
      await this.refreshModel.deleteMany({ familyId: record.familyId });
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    record.used = true;
    await record.save();

    const user = await this.users.findById(record.userId);
    if (!user) throw new UnauthorizedException();
    return this.issueTokens(user.id, user.role, record.familyId);
  }

  async logout(token: string) {
    const record = await this.refreshModel.findOne({ tokenHash: sha256(token) });
    if (record) await this.refreshModel.deleteMany({ familyId: record.familyId });
    return { loggedOut: true };
  }

  async setupTwoFactor(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException();
    if (user.twoFactorEnabled) {
      throw new ConflictException('Two-factor authentication is already enabled');
    }

    const secret = this.totp.generateSecret();
    await this.users.saveTwoFactorSecret(userId, secret);
    const otpauth = this.totp.generateURI({
      label: user.email,
      issuer: 'EvalForge',
      secret,
    });

    return { otpauth, qrCode: await QRCode.toDataURL(otpauth) };
  }

  async enableTwoFactor(userId: string, otp: string) {
    const user = await this.users.findById(userId);
    if (
      !user?.twoFactorSecret ||
      !(await this.totp.verify({ token: otp, secret: user.twoFactorSecret })).valid
    ) {
      throw new BadRequestException('Invalid OTP');
    }

    await this.users.enableTwoFactor(userId);
    return { twoFactorEnabled: true };
  }

  async disableTwoFactor(userId: string, otp: string) {
    const user = await this.users.findById(userId);
    if (
      !user?.twoFactorSecret ||
      !(await this.totp.verify({ token: otp, secret: user.twoFactorSecret })).valid
    ) {
      throw new BadRequestException('Invalid OTP');
    }

    await this.users.disableTwoFactor(userId);
    return { twoFactorEnabled: false };
  }

  private async issueTokens(userId: string, role: string, familyId: string = randomUUID()) {
    const accessToken = await this.jwt.signAsync({ sub: userId, role });
    const refreshToken = randomBytes(48).toString('hex');

    await this.refreshModel.create({
      userId,
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });

    return { accessToken, refreshToken };
  }
}