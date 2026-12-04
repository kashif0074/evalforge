import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import { TraceEvent, TraceEventSchema } from './trace-event.schema.js';

@Module({
  imports: [
    ApiKeysModule,
    MongooseModule.forFeature([{ name: TraceEvent.name, schema: TraceEventSchema }]),
  ],
  controllers: [EventsController],
  providers: [EventsService],
})
export class EventsModule {}