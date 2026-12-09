import {
  Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RunsService } from './runs.service.js';
import {
  AddResultsDto, CreateRunDto, ListResultsQueryDto, ListRunsQueryDto,
} from './dto/runs.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('runs')
export class RunsController {
  constructor(private runs: RunsService) {}

  @Post()
  create(@Req() req: any, @Body() dto: CreateRunDto) {
    return this.runs.create(req.user.sub, dto);
  }

  @Get()
  list(@Req() req: any, @Query() q: ListRunsQueryDto) {
    return this.runs.list(req.user.sub, q.datasetId);
  }

  @Get(':id')
  get(@Req() req: any, @Param('id') id: string) {
    return this.runs.get(req.user.sub, id);
  }

  @Post(':id/results')
  addResults(@Req() req: any, @Param('id') id: string, @Body() dto: AddResultsDto) {
    return this.runs.addResults(req.user.sub, id, dto.results);
  }

  @Get(':id/results')
  listResults(@Req() req: any, @Param('id') id: string, @Query() q: ListResultsQueryDto) {
    return this.runs.listResults(req.user.sub, id, q);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.runs.remove(req.user.sub, id);
  }
}