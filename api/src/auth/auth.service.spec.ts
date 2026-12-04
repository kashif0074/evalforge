import { Test, type TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { hash } from 'bcrypt';
import { OTP } from 'otplib';
import { AuthService } from './auth.service.js';
import { RefreshToken } from './refresh-token.schema.js';
import { UsersService } from '../users/users.service.js';

describe('AuthService two-factor authentication', () => {
  const totp = new OTP({ strategy: 'totp' });
  let service: AuthService;
  let moduleRef: TestingModule;
  let users: {
    findByEmail: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    saveTwoFactorSecret: ReturnType<typeof vi.fn>;
    enableTwoFactor: ReturnType<typeof vi.fn>;
    disableTwoFactor: ReturnType<typeof vi.fn>;
  };
  let jwt: { signAsync: ReturnType<typeof vi.fn> };
  let refreshModel: { create: ReturnType<typeof vi.fn> };
  let user: {
    id: string;
    email: string;
    role: string;
    passwordHash: string;
    twoFactorEnabled: boolean;
    twoFactorSecret?: string;
  };

  beforeEach(async () => {
    user = {
      id: 'user-id',
      email: 'user@example.com',
      role: 'owner',
      passwordHash: await hash('correct-password', 4),
      twoFactorEnabled: false,
    };
    users = {
      findByEmail: vi.fn(),
      findById: vi.fn(),
      saveTwoFactorSecret: vi.fn(),
      enableTwoFactor: vi.fn(),
      disableTwoFactor: vi.fn(),
    };
    jwt = { signAsync: vi.fn().mockResolvedValue('access-token') };
    refreshModel = { create: vi.fn().mockResolvedValue(undefined) };

    moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
        { provide: getModelToken(RefreshToken.name), useValue: refreshModel },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('requires a valid OTP when two-factor authentication is enabled', async () => {
    user.twoFactorEnabled = true;
    user.twoFactorSecret = totp.generateSecret();
    users.findByEmail.mockResolvedValue(user);

    await expect(service.login(user.email, 'correct-password')).rejects.toThrow(
      'OTP required',
    );

    const validOtp = await totp.generate({ secret: user.twoFactorSecret });
    const invalidOtp = validOtp === '000000' ? '000001' : '000000';
    await expect(
      service.login(user.email, 'correct-password', invalidOtp),
    ).rejects.toThrow('Invalid OTP');
    expect(refreshModel.create).not.toHaveBeenCalled();
  });

  it('sets up a QR code and enables then disables two-factor authentication', async () => {
    users.findById.mockResolvedValue(user);
    users.saveTwoFactorSecret.mockResolvedValue(undefined);

    const setup = await service.setupTwoFactor(user.id);
    expect(setup.otpauth).toContain('otpauth://totp/');
    expect(setup.qrCode).toMatch(/^data:image\/png;base64,/);

    const savedSecret = users.saveTwoFactorSecret.mock.calls[0][1];
    user.twoFactorSecret = savedSecret;
    const otp = await totp.generate({ secret: savedSecret });

    expect(await service.enableTwoFactor(user.id, otp)).toEqual({
      twoFactorEnabled: true,
    });
    expect(users.enableTwoFactor).toHaveBeenCalledWith(user.id);

    expect(await service.disableTwoFactor(user.id, otp)).toEqual({
      twoFactorEnabled: false,
    });
    expect(users.disableTwoFactor).toHaveBeenCalledWith(user.id);
  });
});
