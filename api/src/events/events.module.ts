import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EventsController } from './events.controller.js';
import { EventsQueryController } from './events-query.controller.js';
import { EventsService } from './events.service.js';
import { LiveController } from './live.controller.js';
import { LiveService } from './live.service.js';
import { TraceEvent, TraceEventSchema } from './trace-event.schema.js';

@Module({
  imports: [
    ApiKeysModule,
    AuthModule,
    MongooseModule.forFeature([{ name: TraceEvent.name, schema: TraceEventSchema }]),
  ],
  controllers: [EventsController, EventsQueryController, LiveController],
  providers: [EventsService, LiveService],
})
export class EventsModule {}