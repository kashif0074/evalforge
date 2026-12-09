import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { DatasetsController } from './datasets.controller.js';
import { DatasetsService } from './datasets.service.js';
import { Dataset, DatasetSchema } from './dataset.schema.js';
import { TestCase, TestCaseSchema } from './test-case.schema.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Dataset.name, schema: DatasetSchema },
      { name: TestCase.name, schema: TestCaseSchema },
    ]),
  ],
  controllers: [DatasetsController],
  providers: [DatasetsService],
})
export class DatasetsModule {}