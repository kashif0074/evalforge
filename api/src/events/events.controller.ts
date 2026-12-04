import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../api-keys/api-key.guard.js';
import { IngestDto } from './dto/ingest.dto.js';
import { EventsService } from './events.service.js';

@UseGuards(ApiKeyGuard)
@Controller('v1/ingest')
export class EventsController {
  constructor(private events: EventsService) {}

  @Post('events')
  @HttpCode(202)
  ingest(@Req() req: any, @Body() dto: IngestDto) {
    return this.events.ingest(req.apiKey.ownerId, dto.events);
  }
}