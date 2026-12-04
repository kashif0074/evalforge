import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ApiKey, ApiKeySchema } from './api-key.schema.js';
import { ApiKeysController, IngestController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';
import { ApiKeyGuard } from './api-key.guard.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([{ name: ApiKey.name, schema: ApiKeySchema }]),
  ],
  controllers: [ApiKeysController, IngestController],
  providers: [ApiKeysService, ApiKeyGuard, JwtAuthGuard],
})
export class ApiKeysModule {}