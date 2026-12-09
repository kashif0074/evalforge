import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsMongoId, IsObject, IsOptional,
  IsString, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';

export class CreateDatasetDto {
  @IsString() @MinLength(1) @MaxLength(100)
  name: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;
}

export class TestCaseDto {
  @IsString() @MinLength(1) @MaxLength(5000)
  input: string;

  @IsOptional() @IsString() @MaxLength(5000)
  expected?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(20)
  @IsString({ each: true }) @MaxLength(5000, { each: true })
  context?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(10)
  @IsString({ each: true }) @MaxLength(50, { each: true })
  tags?: string[];

  @IsOptional() @IsObject()
  metadata?: Record<string, unknown>;
}

export class AddCasesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200)
  @ValidateNested({ each: true }) @Type(() => TestCaseDto)
  cases: TestCaseDto[];
}

export class ListCasesQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;

  // paging cursor: the "id" of the last case you received
  @IsOptional() @IsMongoId()
  after?: string;
}