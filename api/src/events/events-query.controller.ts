import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ListQueryDto, SummaryQueryDto } from './dto/query.dto.js';
import { EventsService } from './events.service.js';

@UseGuards(JwtAuthGuard)
@Controller('events')
export class EventsQueryController {
  constructor(private events: EventsService) {}

  @Get()
  list(@Req() req: any, @Query() q: ListQueryDto) {
    return this.events.list(req.user.sub, q);
  }

  @Get('summary')
  summary(@Req() req: any, @Query() q: SummaryQueryDto) {
    return this.events.summary(req.user.sub, q.days);
  }
}