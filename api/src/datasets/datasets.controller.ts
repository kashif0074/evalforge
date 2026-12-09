import {
  Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { DatasetsService } from './datasets.service.js';
import { AddCasesDto, CreateDatasetDto, ListCasesQueryDto } from './dto/datasets.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('datasets')
export class DatasetsController {
  constructor(private datasets: DatasetsService) {}

  @Post()
  create(@Req() req: any, @Body() dto: CreateDatasetDto) {
    return this.datasets.create(req.user.sub, dto);
  }

  @Get()
  list(@Req() req: any) {
    return this.datasets.list(req.user.sub);
  }

  @Get(':id')
  get(@Req() req: any, @Param('id') id: string) {
    return this.datasets.get(req.user.sub, id);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.datasets.remove(req.user.sub, id);
  }

  @Post(':id/cases')
  addCases(@Req() req: any, @Param('id') id: string, @Body() dto: AddCasesDto) {
    return this.datasets.addCases(req.user.sub, id, dto.cases);
  }

  @Get(':id/cases')
  listCases(@Req() req: any, @Param('id') id: string, @Query() q: ListCasesQueryDto) {
    return this.datasets.listCases(req.user.sub, id, q);
  }

  @Delete(':id/cases/:caseId')
  removeCase(@Req() req: any, @Param('id') id: string, @Param('caseId') caseId: string) {
    return this.datasets.removeCase(req.user.sub, id, caseId);
  }
}