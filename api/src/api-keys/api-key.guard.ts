import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service.js';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private keys: ApiKeysService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const raw = req.headers['x-api-key'];
    if (typeof raw !== 'string') throw new UnauthorizedException('Missing API key');

    const key = await this.keys.validate(raw);
    if (!key) throw new UnauthorizedException('Invalid or revoked API key');

    req.apiKey = key;
    return true;
  }
}