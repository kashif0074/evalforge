import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isObjectId } from '../common/object-id.js';
import { Dataset, type DatasetDocument } from '../datasets/dataset.schema.js';
import { TestCase, type TestCaseDocument } from '../datasets/test-case.schema.js';
import { Run, type RunDocument } from './run.schema.js';
import { RunResult, type RunResultDocument } from './run-result.schema.js';
import { evaluatorName, runEvaluator, type EvaluatorConfig } from './evaluators.js';
import type {
  CreateRunDto, ListResultsQueryDto, ResultDto,
} from './dto/runs.dto.js';

const MAX_RUNS_PER_OWNER = 200;

const rate = (passed: number, failed: number) =>
  passed + failed > 0 ? passed / (passed + failed) : null;

@Injectable()
export class RunsService {
  constructor(
    @InjectModel(Run.name) private runs: Model<RunDocument>,
    @InjectModel(RunResult.name) private results: Model<RunResultDocument>,
    @InjectModel(Dataset.name) private datasets: Model<DatasetDocument>,
    @InjectModel(TestCase.name) private cases: Model<TestCaseDocument>,
  ) {}

  async create(ownerId: string, dto: CreateRunDto) {
    const evaluators: EvaluatorConfig[] = dto.evaluators.map((e) => ({
      type: e.type,
      name: evaluatorName(e),
      value: e.value,
      caseSensitive: e.caseSensitive,
    }));
    const names = evaluators.map((e) => e.name);
    if (new Set(names).size !== names.length) {
      throw new BadRequestException('Evaluator names must be unique: give each one a "name"');
    }
    if ((await this.runs.countDocuments({ ownerId })) >= MAX_RUNS_PER_OWNER) {
      throw new BadRequestException(`You can keep at most ${MAX_RUNS_PER_OWNER} runs`);
    }
    const dataset = await this.datasets.findOne({ _id: dto.datasetId, ownerId });
    if (!dataset) throw new NotFoundException('Dataset not found');

    const total = await this.cases.countDocuments({ ownerId, datasetId: dto.datasetId });
    if (total === 0) throw new BadRequestException('This dataset has no test cases');

    const run = await this.runs.create({
      ownerId,
      datasetId: dto.datasetId,
      datasetName: dataset.name,
      name: dto.name?.trim() || `${dataset.name} run`,
      evaluators,
      total,
      status: 'running',
    });
    return this.view(run);
  }

  async list(ownerId: string, datasetId?: string) {
    const filter: Record<string, unknown> = { ownerId };
    if (datasetId) filter.datasetId = datasetId;
    const items = await this.runs.find(filter).sort({ createdAt: -1 }).limit(100).lean();

    // one query for all the counts, instead of one per run
    const ids = items.map((r) => String(r._id));
    const counts = await this.results.aggregate<{ _id: string; completed: number; passed: number }>([
      { $match: { ownerId, runId: { $in: ids } } },
      { $group: { _id: '$runId', completed: { $sum: 1 }, passed: { $sum: { $cond: ['$passed', 1, 0] } } } },
    ]);
    const byId = new Map(counts.map((c) => [c._id, c]));
    return items.map((r) => {
      const c = byId.get(String(r._id));
      return { ...this.view(r), completed: c?.completed ?? 0, passed: c?.passed ?? 0 };
    });
  }

  async get(ownerId: string, id: string) {
    const run = await this.owned(ownerId, id);

    const [overall] = await this.results.aggregate<{
      completed: number; passed: number; errors: number; avgLatencyMs: number | null;
    }>([
      { $match: { ownerId, runId: id } },
      {
        $group: {
          _id: null,
          completed: { $sum: 1 },
          passed: { $sum: { $cond: ['$passed', 1, 0] } },
          errors: { $sum: { $cond: ['$errored', 1, 0] } },
          avgLatencyMs: { $avg: '$latencyMs' },
        },
      },
    ]);

    const perEval = await this.results.aggregate<{
      _id: string; passed: number; failed: number; skipped: number;
    }>([
      { $match: { ownerId, runId: id } },
      { $unwind: '$scores' },
      {
        $group: {
          _id: '$scores.evaluator',
          passed: { $sum: { $cond: [{ $eq: ['$scores.passed', true] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$scores.passed', false] }, 1, 0] } },
          skipped: { $sum: { $cond: [{ $eq: ['$scores.passed', null] }, 1, 0] } },
        },
      },
    ]);
    const statsByName = new Map(perEval.map((p) => [p._id, p]));

    const completed = overall?.completed ?? 0;
    const passed = overall?.passed ?? 0;
    return {
      ...this.view(run),
      completed,
      passed,
      failed: completed - passed,
      errors: overall?.errors ?? 0,
      passRate: completed ? passed / completed : null,
      avgLatencyMs: overall?.avgLatencyMs != null ? Math.round(overall.avgLatencyMs) : null,
      byEvaluator: run.evaluators.map((e) => {
        const s = statsByName.get(String(e.name));
        const p = s?.passed ?? 0;
        const f = s?.failed ?? 0;
        return { name: e.name, passed: p, failed: f, skipped: s?.skipped ?? 0, passRate: rate(p, f) };
      }),
    };
  }

  async addResults(ownerId: string, id: string, items: ResultDto[]) {
    const run = await this.owned(ownerId, id);
    if (run.status === 'completed') throw new ConflictException('This run is already complete');

    // the first result for a case wins if a batch repeats it
    const unique = new Map<string, ResultDto>();
    for (const r of items) if (!unique.has(r.caseId)) unique.set(r.caseId, r);
    const ids = [...unique.keys()];

    const already = new Set<string>(
      await this.results.distinct('caseId', { ownerId, runId: id, caseId: { $in: ids } }),
    );
    // only cases that really belong to this user's dataset
    const found = await this.cases
      .find({ ownerId, datasetId: run.datasetId, _id: { $in: ids } })
      .lean();
    const caseById = new Map(found.map((c) => [String(c._id), c]));

    const docs: Record<string, unknown>[] = [];
    let unknownCases = 0;
    for (const [caseId, r] of unique) {
      if (already.has(caseId)) continue;
      const tc = caseById.get(caseId);
      if (!tc) {
        unknownCases++;
        continue;
      }
      const errored = !!r.error;
      const output = r.output ?? '';
      const scores = errored
        ? []
        : run.evaluators.map((e) => runEvaluator(e, output, tc.expected));
      docs.push({
        ownerId,
        runId: id,
        caseId,
        input: tc.input,
        expected: tc.expected,
        output,
        error: r.error,
        latencyMs: r.latencyMs,
        scores,
        errored,
        // a case passes when nothing failed (skipped scores don't count against it)
        passed: !errored && scores.every((s) => s.passed !== false),
      });
    }

    if (docs.length) {
      try {
        await this.results.insertMany(docs);
      } catch (err: any) {
        if (err?.code === 11000) {
          throw new ConflictException('Some results arrived twice at the same time: retry the batch');
        }
        throw err;
      }
    }

    const stored = await this.results.countDocuments({ ownerId, runId: id });
    let status = run.status;
    if (stored >= run.total) {
      await this.runs.updateOne({ _id: id, ownerId }, { status: 'completed', completedAt: new Date() });
      status = 'completed';
    }
    return {
      added: docs.length,
      duplicates: items.length - unique.size + already.size,
      unknownCases,
      completed: stored,
      total: run.total,
      status,
    };
  }

  async listResults(ownerId: string, id: string, q: ListResultsQueryDto) {
    await this.owned(ownerId, id);
    const limit = q.limit ?? 50;
    const filter: Record<string, unknown> = { ownerId, runId: id };
    if (q.status) filter.passed = q.status === 'passed';
    if (q.after) filter._id = { $gt: q.after };

    const items = await this.results.find(filter).sort({ _id: 1 }).limit(limit).lean();
    const mapped = items.map((r) => ({
      id: String(r._id),
      caseId: r.caseId,
      input: r.input,
      expected: r.expected,
      output: r.output,
      error: r.error,
      latencyMs: r.latencyMs,
      passed: r.passed,
      scores: r.scores,
    }));
    return {
      items: mapped,
      nextAfter: items.length === limit ? mapped[mapped.length - 1].id : null,
    };
  }

  async remove(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    await this.runs.deleteOne({ _id: id, ownerId });
    await this.results.deleteMany({ ownerId, runId: id });
    return { deleted: true };
  }

  // Every lookup filters by ownerId, so one user can never reach another's runs.
  private async owned(ownerId: string, id: string) {
    if (!isObjectId(id)) throw new NotFoundException();
    const run = await this.runs.findOne({ _id: id, ownerId });
    if (!run) throw new NotFoundException();
    return run;
  }

  private view(r: {
    _id: unknown; name: string; datasetId: string; datasetName: string; status: string;
    total: number; evaluators: EvaluatorConfig[]; createdAt?: Date; completedAt?: Date;
  }) {
    return {
      id: String(r._id),
      name: r.name,
      datasetId: r.datasetId,
      datasetName: r.datasetName,
      status: r.status,
      total: r.total,
      evaluators: r.evaluators,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
    };
  }
}