import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { ApiKeysService } from './api-keys.service.js';

class CreateKeyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;
}

/** Dashboard endpoints: a logged-in person manages their keys. */
@UseGuards(JwtAuthGuard)
@Controller('api-keys')
export class ApiKeysController {
  constructor(private keys: ApiKeysService) {}

  @Post()
  create(@Req() req: any, @Body() dto: CreateKeyDto) {
    return this.keys.create(req.user.sub, dto.name);
  }

  @Get()
  list(@Req() req: any) {
    return this.keys.list(req.user.sub);
  }

  @Delete(':id')
  revoke(@Req() req: any, @Param('id') id: string) {
    return this.keys.revoke(req.user.sub, id);
  }
}

/** SDK endpoint (stub). In Phase 2 this becomes the real trace ingestion. */
@Controller('v1/ingest')
export class IngestController {
  @UseGuards(ApiKeyGuard)
  @Post('events')
  events() {
    return { accepted: true };
  }
}