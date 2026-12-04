import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;

  // paging cursor: the "_id" of the last item you received
  @IsOptional() @IsMongoId()
  before?: string;

  @IsOptional() @IsIn(['ok', 'error'])
  status?: string;

  @IsOptional() @IsString() @MaxLength(100)
  traceId?: string;
}

export class SummaryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90)
  days?: number;
}