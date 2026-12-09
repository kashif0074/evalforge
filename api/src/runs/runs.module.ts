import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { Dataset, DatasetSchema } from '../datasets/dataset.schema.js';
import { TestCase, TestCaseSchema } from '../datasets/test-case.schema.js';
import { RunsController } from './runs.controller.js';
import { RunsService } from './runs.service.js';
import { Run, RunSchema } from './run.schema.js';
import { RunResult, RunResultSchema } from './run-result.schema.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Run.name, schema: RunSchema },
      { name: RunResult.name, schema: RunResultSchema },
      { name: Dataset.name, schema: DatasetSchema },
      { name: TestCase.name, schema: TestCaseSchema },
    ]),
  ],
  controllers: [RunsController],
  providers: [RunsService],
})
export class RunsModule {}