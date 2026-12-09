import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isObjectId } from '../common/object-id.js';
import { Dataset, type DatasetDocument } from './dataset.schema.js';
import { TestCase, type TestCaseDocument } from './test-case.schema.js';
import type { CreateDatasetDto, ListCasesQueryDto, TestCaseDto } from './dto/datasets.dto.js';

const MAX_DATASETS_PER_OWNER = 50;
const MAX_CASES_PER_DATASET = 1000;

@Injectable()
export class DatasetsService {
  constructor(
    @InjectModel(Dataset.name) private datasets: Model<DatasetDocument>,
    @InjectModel(TestCase.name) private cases: Model<TestCaseDocument>,
  ) {}

  async create(ownerId: string, dto: CreateDatasetDto) {
    if ((await this.datasets.countDocuments({ ownerId })) >= MAX_DATASETS_PER_OWNER) {
      throw new BadRequestException(`You can have at most ${MAX_DATASETS_PER_OWNER} datasets`);
    }
    try {
      const d = await this.datasets.create({
        ownerId,
        name: dto.name.trim(),
        description: dto.description?.trim() || undefined,
      });
      return this.view(d, 0);
    } catch (err: any) {
      if (err?.code === 11000) throw new ConflictException('A dataset with this name already exists');
      throw err;
    }
  }

  async list(ownerId: string) {
    const items = await this.datasets.find({ ownerId }).sort({ createdAt: -1 }).lean();
    // one query for all the counts, instead of one per dataset
    const counts = await this.cases.aggregate<{ _id: string; n: number }>([
      { $match: { ownerId } },
      { $group: { _id: '$datasetId', n: { $sum: 1 } } },
    ]);
    const byId = new Map(counts.map((c) => [c._id, c.n]));
    return items.map((d) => this.view(d, byId.get(String(d._id)) ?? 0));
  }

  async get(ownerId: string, id: string) {
    const d = await this.owned(ownerId, id);
    const count = await this.cases.countDocuments({ ownerId, datasetId: id });
    return this.view(d, count);
  }

  async remove(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    await this.datasets.deleteOne({ _id: id, ownerId });
    await this.cases.deleteMany({ ownerId, datasetId: id });
    return { deleted: true };
  }

  async addCases(ownerId: string, id: string, items: TestCaseDto[]) {
    await this.owned(ownerId, id);
    const existing = await this.cases.countDocuments({ ownerId, datasetId: id });
    if (existing + items.length > MAX_CASES_PER_DATASET) {
      throw new BadRequestException(
        `A dataset can hold at most ${MAX_CASES_PER_DATASET} test cases (it has ${existing})`,
      );
    }
    const inserted = await this.cases.insertMany(
      items.map((c) => ({ ...c, ownerId, datasetId: id })),
    );
    return { added: inserted.length };
  }

  async listCases(ownerId: string, id: string, q: ListCasesQueryDto) {
    await this.owned(ownerId, id);
    const limit = q.limit ?? 50;
    const filter: Record<string, unknown> = { ownerId, datasetId: id };
    if (q.after) filter._id = { $gt: q.after };

    const items = await this.cases.find(filter).sort({ _id: 1 }).limit(limit).lean();
    const mapped = items.map((c) => ({
      id: String(c._id),
      input: c.input,
      expected: c.expected,
      context: c.context,
      tags: c.tags,
      metadata: c.metadata,
    }));
    return {
      items: mapped,
      // pass this as ?after=... to get the next page
      nextAfter: items.length === limit ? mapped[mapped.length - 1].id : null,
    };
  }

  async removeCase(ownerId: string, id: string, caseId: string) {
    await this.owned(ownerId, id);
    if (!isObjectId(caseId)) throw new NotFoundException();
    const res = await this.cases.deleteOne({ _id: caseId, ownerId, datasetId: id });
    if (!res.deletedCount) throw new NotFoundException();
    return { deleted: true };
  }

  // Every lookup filters by ownerId, so one user can never reach another's data.
  private async owned(ownerId: string, id: string) {
    if (!isObjectId(id)) throw new NotFoundException();
    const d = await this.datasets.findOne({ _id: id, ownerId });
    if (!d) throw new NotFoundException();
    return d;
  }

  private view(
    d: { _id: unknown; name: string; description?: string; createdAt?: Date },
    caseCount: number,
  ) {
    return {
      id: String(d._id),
      name: d.name,
      description: d.description,
      caseCount,
      createdAt: d.createdAt,
    };
  }
}