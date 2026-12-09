import { Injectable, type MessageEvent } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Observable, Subject, filter, interval, map, merge, of } from 'rxjs';

const TICKET_TTL_MS = 30_000;
const HEARTBEAT_MS = 25_000;

@Injectable()
export class LiveService {
  private readonly updates = new Subject<{ ownerId: string; count: number }>();
  private readonly tickets = new Map<string, { ownerId: string; expires: number }>();

  /** Tell every open stream of this owner that new events arrived. */
  publish(ownerId: string, count: number) {
    this.updates.next({ ownerId, count });
  }

  /** A short-lived, single-use pass for opening one stream. */
  issueTicket(ownerId: string): string {
    const now = Date.now();
    for (const [t, v] of this.tickets) if (v.expires < now) this.tickets.delete(t);
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, { ownerId, expires: now + TICKET_TTL_MS });
    return ticket;
  }

  /** Returns the owner if the ticket is valid. The ticket is burned either way. */
  consume(ticket?: string): string | null {
    if (!ticket) return null;
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!entry || entry.expires < Date.now()) return null;
    return entry.ownerId;
  }

  stream(ownerId: string): Observable<MessageEvent> {
    const ready = of<MessageEvent>({ type: 'ready', data: {} });
    const updates = this.updates.pipe(
      filter((u) => u.ownerId === ownerId),
      map((u): MessageEvent => ({ data: { count: u.count } })),
    );
    // keeps proxies from closing an idle connection
    const heartbeat = interval(HEARTBEAT_MS).pipe(
      map((): MessageEvent => ({ type: 'ping', data: {} })),
    );
    return merge(ready, updates, heartbeat);
  }
}