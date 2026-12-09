import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

export type EvaluatorType = 'exact_match' | 'contains' | 'json_valid';

export interface EvaluatorConfig {
  type: EvaluatorType;
  name?: string;
  value?: string;
  caseSensitive?: boolean;
}

export interface RunSummary {
  id: string;
  name: string;
  datasetId: string;
  datasetName: string;
  status: 'running' | 'completed';
  total: number;
  evaluators: EvaluatorConfig[];
  createdAt?: string;
  completedAt?: string;
  completed?: number;
  passed?: number;
}

export interface RunDetail extends RunSummary {
  completed: number;
  passed: number;
  failed: number;
  errors: number;
  passRate: number | null;
  avgLatencyMs: number | null;
  byEvaluator: Array<{
    name: string;
    passed: number;
    failed: number;
    skipped: number;
    passRate: number | null;
  }>;
}

export interface RunResult {
  id: string;
  caseId: string;
  input: string;
  expected?: string;
  output: string;
  error?: string;
  latencyMs?: number;
  passed: boolean;
  scores: Array<{ evaluator: string; passed: boolean | null; detail?: string }>;
}

export interface ResultsPage {
  items: RunResult[];
  nextAfter: string | null;
}

export interface NewResult {
  caseId: string;
  output?: string;
  error?: string;
  latencyMs?: number;
}

@Injectable({ providedIn: 'root' })
export class RunsApi {
  private http = inject(HttpClient);

  list(datasetId?: string) {
    let params = new HttpParams();
    if (datasetId) params = params.set('datasetId', datasetId);
    return this.http.get<RunSummary[]>('/api/runs', { params });
  }

  create(datasetId: string, name: string, evaluators: EvaluatorConfig[]) {
    return this.http.post<RunSummary>('/api/runs', {
      datasetId,
      name: name || undefined,
      evaluators,
    });
  }

  get(id: string) {
    return this.http.get<RunDetail>(`/api/runs/${id}`);
  }

  addResults(id: string, results: NewResult[]) {
    return this.http.post<{
      added: number;
      duplicates: number;
      unknownCases: number;
      completed: number;
      total: number;
      status: RunSummary['status'];
    }>(`/api/runs/${id}/results`, { results });
  }

  listResults(id: string, after?: string | null, limit = 200) {
    let params = new HttpParams().set('limit', limit);
    if (after) params = params.set('after', after);
    return this.http.get<ResultsPage>(`/api/runs/${id}/results`, { params });
  }

  remove(id: string) {
    return this.http.delete<{ deleted: boolean }>(`/api/runs/${id}`);
  }
}
