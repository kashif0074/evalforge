import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Dataset, DatasetsApi, TestCase } from '../../core/datasets-api';
import { RunDetail, RunSummary, RunsApi } from '../../core/runs-api';
import { RunsPage } from './runs';

describe('RunsPage', () => {
  it('creates a run and submits outputs through the Runs API', async () => {
    const dataset: Dataset = {
      id: 'dataset-id',
      name: 'Support questions',
      caseCount: 1,
    };
    const testCase: TestCase = {
      id: 'case-id',
      input: 'What is the refund window?',
      expected: '30 days',
    };
    const run: RunSummary = {
      id: 'run-id',
      name: 'Support questions run',
      datasetId: dataset.id,
      datasetName: dataset.name,
      status: 'running',
      total: 1,
      evaluators: [{ type: 'exact_match', name: 'exact_match', caseSensitive: false }],
      completed: 0,
      passed: 0,
    };
    const detail: RunDetail = {
      ...run,
      completed: 0,
      passed: 0,
      failed: 0,
      errors: 0,
      passRate: null,
      avgLatencyMs: null,
      byEvaluator: [{ name: 'exact_match', passed: 0, failed: 0, skipped: 0, passRate: null }],
    };
    const datasetsApi = {
      list: vi.fn(() => of([dataset])),
      listCases: vi.fn(() => of({ items: [testCase], nextAfter: null })),
    };
    const runsApi = {
      list: vi.fn(() => of([run])),
      create: vi.fn(() => of(run)),
      get: vi.fn(() => of(detail)),
      listResults: vi.fn(() => of({ items: [], nextAfter: null })),
      addResults: vi.fn(() => of({
        added: 1,
        duplicates: 0,
        unknownCases: 0,
        completed: 1,
        total: 1,
        status: 'completed' as const,
      })),
      remove: vi.fn(() => of({ deleted: true })),
    };

    await TestBed.configureTestingModule({
      imports: [RunsPage],
      providers: [
        { provide: DatasetsApi, useValue: datasetsApi },
        { provide: RunsApi, useValue: runsApi },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(RunsPage);
    const page = fixture.componentInstance;
    await page.ngOnInit();
    expect(page.datasets()).toEqual([dataset]);
    page.datasetId.set(dataset.id);
    await page.createRun();
    expect(runsApi.create).toHaveBeenCalled();
    expect(page.error()).toBe('');
    expect(page.selectedRun()?.id).toBe(run.id);
    expect(page.cases()).toEqual([testCase]);

    page.setOutput(testCase.id, '30 days');
    expect(page.pendingOutputCount()).toBe(1);
    await page.submitOutputs();
    expect(runsApi.addResults).toHaveBeenCalledWith(run.id, [
      { caseId: testCase.id, output: '30 days' },
    ]);
  });
});
