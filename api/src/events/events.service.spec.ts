import type { Model } from 'mongoose';
import { EventsService } from './events.service.js';
import type { EventDto } from './dto/ingest.dto.js';
import { LiveService } from './live.service.js';
import { TraceEvent, type TraceEventDocument } from './trace-event.schema.js';

describe('EventsService ingest', () => {
  const ownerId = 'owner-id';
  const events = [
    { eventId: 'event-1', traceId: 'trace-1', name: 'call', startedAt: '2026-01-01T00:00:00Z' },
    { eventId: 'event-2', traceId: 'trace-2', name: 'call', startedAt: '2026-01-01T00:00:00Z' },
  ] as EventDto[];
  let service: EventsService;
  let model: { insertMany: ReturnType<typeof vi.fn> };
  let live: { publish: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    model = { insertMany: vi.fn() };
    live = { publish: vi.fn() };
    service = new EventsService(
      model as unknown as Model<TraceEventDocument>,
      live as unknown as LiveService,
    );
  });

  it('publishes the accepted count after successful insertion', async () => {
    model.insertMany.mockResolvedValue([{}, {}]);

    await expect(service.ingest(ownerId, events)).resolves.toEqual({
      accepted: 2,
      duplicates: 0,
    });
    expect(live.publish).toHaveBeenCalledWith(ownerId, 2);
  });

  it('does not publish when the batch contains only duplicates', async () => {
    model.insertMany.mockRejectedValue({
      writeErrors: [{ err: { code: 11000 } }, { err: { code: 11000 } }],
    });

    await expect(service.ingest(ownerId, events)).resolves.toEqual({
      accepted: 0,
      duplicates: 2,
    });
    expect(live.publish).not.toHaveBeenCalled();
  });

  it('publishes only the accepted count for a partially duplicated batch', async () => {
    model.insertMany.mockRejectedValue({
      writeErrors: [{ err: { code: 11000 } }],
    });

    await expect(service.ingest(ownerId, events)).resolves.toEqual({
      accepted: 1,
      duplicates: 1,
    });
    expect(live.publish).toHaveBeenCalledWith(ownerId, 1);
  });
});
