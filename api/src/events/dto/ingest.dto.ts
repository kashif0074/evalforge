import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsNumber,
  IsObject, IsOptional, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class EventDto {
  @IsString() @MaxLength(100) eventId: string;
  @IsString() @MaxLength(100) traceId: string;
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsString() @MaxLength(100) provider?: string;
  @IsOptional() @IsString() @MaxLength(5000) input?: string;
  @IsOptional() @IsString() @MaxLength(5000) output?: string;
  @IsOptional() @IsNumber() @Min(0) promptTokens?: number;
  @IsOptional() @IsNumber() @Min(0) completionTokens?: number;
  @IsOptional() @IsNumber() @Min(0) latencyMs?: number;
  @IsOptional() @IsNumber() @Min(0) costUsd?: number;
  @IsOptional() @IsIn(['ok', 'error']) status?: string;
  @IsOptional() @IsString() @MaxLength(2000) error?: string;
  @IsDateString() startedAt: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class IngestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EventDto)
  events: EventDto[];
}