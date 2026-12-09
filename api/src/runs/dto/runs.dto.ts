import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsMongoId, IsOptional,
  IsString, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { EVALUATOR_TYPES } from '../evaluators.js';
import type { EvaluatorType } from '../evaluators.js';

export class EvaluatorDto {
  @IsIn(EVALUATOR_TYPES)
  type: EvaluatorType;

  @IsOptional() @IsString() @MinLength(1) @MaxLength(50)
  name?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  value?: string;

  @IsOptional() @IsBoolean()
  caseSensitive?: boolean;
}

export class CreateRunDto {
  @IsMongoId()
  datasetId: string;

  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10)
  @ValidateNested({ each: true }) @Type(() => EvaluatorDto)
  evaluators: EvaluatorDto[];
}

export class ResultDto {
  @IsMongoId()
  caseId: string;

  @IsOptional() @IsString() @MaxLength(10000)
  output?: string;

  // set when your app failed to answer this case at all
  @IsOptional() @IsString() @MaxLength(2000)
  error?: string;

  @IsOptional() @IsInt() @Min(0) @Max(3600000)
  latencyMs?: number;
}

export class AddResultsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50)
  @ValidateNested({ each: true }) @Type(() => ResultDto)
  results: ResultDto[];
}

export class ListRunsQueryDto {
  @IsOptional() @IsMongoId()
  datasetId?: string;
}

export class ListResultsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;

  @IsOptional() @IsMongoId()
  after?: string;

  @IsOptional() @IsIn(['passed', 'failed'])
  status?: 'passed' | 'failed';
}