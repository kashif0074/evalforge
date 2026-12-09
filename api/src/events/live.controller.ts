import {
  Controller, HttpCode, Post, Query, Req, Sse, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { LiveService } from './live.service.js';

@Controller('events')
export class LiveController {
  constructor(private live: LiveService) {}

  // Logged-in users trade their token for a one-time stream ticket.
  @UseGuards(JwtAuthGuard)
  @Post('stream-ticket')
  @HttpCode(200)
  ticket(@Req() req: any) {
    return { ticket: this.live.issueTicket(req.user.sub) };
  }

  // The stream itself: the ticket is the only credential.
  @Sse('stream')
  stream(@Query('ticket') ticket?: string): Observable<MessageEvent> {
    const ownerId = this.live.consume(ticket);
    if (!ownerId) throw new UnauthorizedException('Invalid or expired ticket');
    return this.live.stream(ownerId);
  }
}