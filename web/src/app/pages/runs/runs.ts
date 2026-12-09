import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CasesPage, Dataset, DatasetsApi, TestCase } from '../../core/datasets-api';
import {
  EvaluatorConfig, EvaluatorType, ResultsPage, RunDetail, RunResult, RunSummary, RunsApi,
} from '../../core/runs-api';

function messageOf(error: any): string {
  const message = error?.error?.message;
  if (Array.isArray(message)) return message.join('; ');
  return message || error?.message || 'Something went wrong.';
}

@Component({
  selector: 'app-runs',
  standalone: true,
  template: `
    <h1>Runs</h1>

    @if (error()) { <p class="msg err">{{ error() }}</p> }
    @if (notice()) { <p class="msg ok">{{ notice() }}</p> }

    <div class="layout">
      <aside>
        <h2>New run</h2>
        <label>
          Dataset
          <select [value]="datasetId()" (change)="datasetId.set($any($event.target).value)">
            <option value="">Select a dataset</option>
            @for (dataset of datasets(); track dataset.id) {
              <option [value]="dataset.id">{{ dataset.name }} ({{ dataset.caseCount }} cases)</option>
            }
          </select>
        </label>
        <label>
          Run name (optional)
          <input maxlength="100" [value]="name()" (input)="name.set($any($event.target).value)" />
        </label>

        <h3>Evaluators</h3>
        <label class="check">
          <input type="checkbox" [checked]="hasEvaluator('exact_match')"
                 (change)="toggleEvaluator('exact_match', $any($event.target).checked)" />
          Exact match
        </label>
        <label class="check">
          <input type="checkbox" [checked]="hasEvaluator('contains')"
                 (change)="toggleEvaluator('contains', $any($event.target).checked)" />
          Contains expected text
        </label>
        @if (hasEvaluator('contains')) {
          <label>
            Text to look for (optional; defaults to each case's expected answer)
            <input [value]="containsValue()"
                   (input)="containsValue.set($any($event.target).value)" />
          </label>
        }
        <label class="check">
          <input type="checkbox" [checked]="hasEvaluator('json_valid')"
                 (change)="toggleEvaluator('json_valid', $any($event.target).checked)" />
          Valid JSON
        </label>
        <label class="check">
          <input type="checkbox" [checked]="caseSensitive()"
                 (change)="caseSensitive.set($any($event.target).checked)" />
          Case-sensitive text checks
        </label>
        <button (click)="createRun()"
                [disabled]="busy() || !selectedDataset()?.caseCount || !selectedEvaluators().length">
          Create run
        </button>

        <h2>Your runs</h2>
        @if (!runs().length) {
          <p class="muted">No runs yet.</p>
        }
        @for (run of runs(); track run.id) {
          <button class="run-item" [class.active]="selectedRun()?.id === run.id"
                  (click)="selectRun(run)" [disabled]="busy()">
            <strong>{{ run.name }}</strong>
            <span>{{ run.datasetName }} · {{ run.completed ?? 0 }}/{{ run.total }} · {{ run.status }}</span>
          </button>
        }
      </aside>

      <section class="main">
        @if (!selectedRun()) {
          <p class="muted">Create or select a run to see its results.</p>
        } @else {
          <div class="head">
            <div>
              <h2>{{ selectedRun()!.name }}</h2>
              <p class="muted">{{ selectedRun()!.datasetName }} · {{ selectedRun()!.status }}</p>
            </div>
            <button class="danger" (click)="deleteRun()" [disabled]="busy()">Delete run</button>
          </div>

          <div class="cards">
            <div class="card"><span>Progress</span><strong>{{ selectedRun()!.completed }}/{{ selectedRun()!.total }}</strong></div>
            <div class="card"><span>Passed</span><strong>{{ selectedRun()!.passed }}</strong></div>
            <div class="card"><span>Failed</span><strong>{{ selectedRun()!.failed }}</strong></div>
            <div class="card"><span>Pass rate</span><strong>{{ formatRate(selectedRun()!.passRate) }}</strong></div>
          </div>

          <h3>Evaluators</h3>
          <div class="evaluator-list">
            @for (evaluator of selectedRun()!.byEvaluator; track evaluator.name) {
              <span class="badge">
                {{ evaluator.name }}: {{ evaluator.passed }} passed, {{ evaluator.failed }} failed,
                {{ evaluator.skipped }} skipped
              </span>
            }
          </div>

          @if (selectedRun()!.status === 'running') {
            <h3>Submit outputs</h3>
            <p class="muted">
              Enter an output for each case, then submit. Runs score supplied outputs; they do not
              generate answers automatically.
            </p>
            @if (!cases().length) {
              <p class="muted">No available cases for this run.</p>
            }
            @for (testCase of cases(); track testCase.id) {
              <article class="case">
                <div class="head">
                  <div>
                    <b>{{ testCase.input }}</b>
                    @if (testCase.expected) { <p class="muted">Expected: {{ testCase.expected }}</p> }
                  </div>
                  @if (resultFor(testCase.id); as result) {
                    <span class="badge" [class.err]="!result.passed">
                      {{ result.passed ? 'Passed' : 'Failed' }}
                    </span>
                  }
                </div>
                @if (resultFor(testCase.id); as result) {
                  @if (result.error) { <p class="error-detail">{{ result.error }}</p> }
                  <p><b>Output:</b> {{ result.output || '(empty)' }}</p>
                  @for (score of result.scores; track score.evaluator) {
                    <p class="score" [class.err]="score.passed === false">
                      {{ score.evaluator }}:
                      {{ score.passed === null ? 'Skipped' : score.passed ? 'Passed' : 'Failed' }}
                      @if (score.detail) { — {{ score.detail }} }
                    </p>
                  }
                } @else {
                  <label>
                    Output
                    <textarea rows="3" [value]="outputs()[testCase.id]"
                              (input)="setOutput(testCase.id, $any($event.target).value)"></textarea>
                  </label>
                }
              </article>
            }
            <button (click)="submitOutputs()" [disabled]="busy() || !pendingOutputCount()">
              Submit {{ pendingOutputCount() }} output(s)
            </button>
          } @else {
            <h3>Results ({{ results().length }})</h3>
            @if (!results().length) { <p class="muted">No results were recorded.</p> }
            @for (result of results(); track result.id) {
              <article class="case">
                <div class="head">
                  <div>
                    <b>{{ result.input }}</b>
                    @if (result.expected) { <p class="muted">Expected: {{ result.expected }}</p> }
                  </div>
                  <span class="badge" [class.err]="!result.passed">
                    {{ result.passed ? 'Passed' : 'Failed' }}
                  </span>
                </div>
                @if (result.error) { <p class="error-detail">{{ result.error }}</p> }
                <p><b>Output:</b> {{ result.output || '(empty)' }}</p>
                @for (score of result.scores; track score.evaluator) {
                  <p class="score" [class.err]="score.passed === false">
                    {{ score.evaluator }}:
                    {{ score.passed === null ? 'Skipped' : score.passed ? 'Passed' : 'Failed' }}
                    @if (score.detail) { — {{ score.detail }} }
                  </p>
                }
              </article>
            }
          }
        }
      </section>
    </div>
  `,
  styles: [`
    .layout { display: grid; grid-template-columns: minmax(240px, 300px) minmax(0, 1fr); gap: 24px; }
    aside { min-width: 0; }
    label { margin: 10px 0; }
    select, textarea { width: 100%; box-sizing: border-box; background: var(--panel); border: 1px solid var(--border); color: var(--text); padding: 10px 12px; border-radius: 8px; }
    textarea { margin-top: 6px; resize: vertical; }
    .check { display: flex; flex-direction: row; align-items: center; gap: 8px; }
    .check input { width: auto; }
    button { cursor: pointer; }
    button:disabled { opacity: .6; cursor: not-allowed; }
    .run-item { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; margin: 6px 0; padding: 10px; background: var(--panel); color: var(--text); border: 1px solid var(--border); border-radius: 8px; text-align: left; }
    .run-item span { color: var(--muted); font-size: .85rem; }
    .run-item.active { border-color: var(--accent); }
    .main { min-width: 0; }
    .head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin: 16px 0; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 12px; }
    .card span { display: block; color: var(--muted); font-size: .85rem; }
    .card strong { display: block; margin-top: 4px; font-size: 1.25rem; }
    .evaluator-list { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
    .case { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 12px; margin: 10px 0; }
    .case p { margin: 8px 0; }
    .msg { padding: 8px; border-radius: 6px; }
    .err, .error-detail { color: #ff6b6b; }
    .msg.err { background: #2a1517; }
    .msg.ok { color: #5fd38d; background: #12201a; }
    .danger { color: #ff6b6b; }
    @media (max-width: 800px) { .layout { grid-template-columns: 1fr; } }
  `],
})
export class RunsPage implements OnInit {
  private runsApi = inject(RunsApi);
  private datasetsApi = inject(DatasetsApi);

  datasets = signal<Dataset[]>([]);
  runs = signal<RunSummary[]>([]);
  selectedRun = signal<RunDetail | null>(null);
  cases = signal<TestCase[]>([]);
  results = signal<RunResult[]>([]);
  outputs = signal<Record<string, string>>({});
  datasetId = signal('');
  name = signal('');
  selectedEvaluators = signal<EvaluatorType[]>(['exact_match']);
  containsValue = signal('');
  caseSensitive = signal(false);
  busy = signal(false);
  error = signal('');
  notice = signal('');

  async ngOnInit() {
    await this.run(async () => {
      const [datasets, runs] = await Promise.all([
        firstValueFrom(this.datasetsApi.list()),
        firstValueFrom(this.runsApi.list()),
      ]);
      this.datasets.set(datasets);
      this.runs.set(runs);
    });
  }

  selectedDataset() {
    return this.datasets().find((dataset) => dataset.id === this.datasetId());
  }

  hasEvaluator(type: EvaluatorType) {
    return this.selectedEvaluators().includes(type);
  }

  toggleEvaluator(type: EvaluatorType, enabled: boolean) {
    this.selectedEvaluators.update((current) =>
      enabled ? [...current, type] : current.filter((value) => value !== type),
    );
  }

  resultFor(caseId: string) {
    return this.results().find((result) => result.caseId === caseId);
  }

  pendingOutputCount() {
    const saved = new Set(this.results().map((result) => result.caseId));
    return this.cases().filter((testCase) =>
      !saved.has(testCase.id) && !!this.outputs()[testCase.id]?.trim(),
    ).length;
  }

  setOutput(caseId: string, output: string) {
    this.outputs.update((current) => ({ ...current, [caseId]: output }));
  }

  formatRate(rate: number | null) {
    return rate === null ? '—' : `${Math.round(rate * 100)}%`;
  }

  createRun() {
    const dataset = this.selectedDataset();
    if (!dataset || !dataset.caseCount || !this.selectedEvaluators().length) return;
    const evaluators: EvaluatorConfig[] = this.selectedEvaluators().map((type) => ({
      type,
      name: type,
      caseSensitive: this.caseSensitive(),
      ...(type === 'contains' && this.containsValue().trim()
        ? { value: this.containsValue().trim() }
        : {}),
    }));
    return this.run(async () => {
      const run = await firstValueFrom(
        this.runsApi.create(dataset.id, this.name().trim(), evaluators),
      );
      this.name.set('');
      this.notice.set(`Created "${run.name}".`);
      await this.refreshRuns();
      await this.loadRun(run.id);
    });
  }

  selectRun(run: RunSummary) {
    return this.run(() => this.loadRun(run.id));
  }

  private async loadRun(id: string) {
    const run = await firstValueFrom(this.runsApi.get(id));
    const [cases, results] = await Promise.all([
      run.status === 'running'
        ? this.loadAllCases(run.datasetId).then((items) => items.slice(0, run.total))
        : Promise.resolve([]),
      this.loadAllResults(run.id),
    ]);
    this.selectedRun.set(run);
    this.cases.set(cases);
    this.results.set(results);
    this.outputs.set({});
  }

  private async loadAllCases(datasetId: string) {
    const cases: TestCase[] = [];
    let after: string | null = null;
    do {
      const page: CasesPage = await firstValueFrom(this.datasetsApi.listCases(datasetId, after, 200));
      cases.push(...page.items);
      after = page.nextAfter;
    } while (after);
    return cases;
  }

  private async loadAllResults(runId: string) {
    const results: RunResult[] = [];
    let after: string | null = null;
    do {
      const page: ResultsPage = await firstValueFrom(this.runsApi.listResults(runId, after, 200));
      results.push(...page.items);
      after = page.nextAfter;
    } while (after);
    return results;
  }

  submitOutputs() {
    const run = this.selectedRun();
    if (!run) return Promise.resolve();
    const saved = new Set(this.results().map((result) => result.caseId));
    const pending = this.cases()
      .filter((testCase) => !saved.has(testCase.id) && !!this.outputs()[testCase.id]?.trim())
      .map((testCase) => ({ caseId: testCase.id, output: this.outputs()[testCase.id] }));
    if (!pending.length) return Promise.resolve();

    return this.run(async () => {
      let added = 0;
      for (let i = 0; i < pending.length; i += 50) {
        const response = await firstValueFrom(
          this.runsApi.addResults(run.id, pending.slice(i, i + 50)),
        );
        added += response.added;
      }
      await Promise.all([this.loadRun(run.id), this.refreshRuns()]);
      const updated = this.selectedRun();
      this.notice.set(
        updated?.status === 'completed'
          ? `Submitted ${added} result(s). Run complete.`
          : `Submitted ${added} result(s).`,
      );
    });
  }

  deleteRun() {
    const run = this.selectedRun();
    if (!run || !confirm(`Delete run "${run.name}" and its results?`)) return Promise.resolve();
    return this.run(async () => {
      await firstValueFrom(this.runsApi.remove(run.id));
      this.runs.update((current) => current.filter((item) => item.id !== run.id));
      this.selectedRun.set(null);
      this.cases.set([]);
      this.results.set([]);
      this.notice.set(`Deleted "${run.name}".`);
    });
  }

  private async refreshRuns() {
    this.runs.set(await firstValueFrom(this.runsApi.list()));
  }

  private async run(action: () => Promise<void>) {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.busy.set(false);
    }
  }
}
