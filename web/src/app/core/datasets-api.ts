import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface Dataset {
  id: string;
  name: string;
  description?: string;
  caseCount: number;
  createdAt?: string;
}

export interface NewCase {
  input: string;
  expected?: string;
  context?: string[];
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export interface TestCase extends NewCase {
  id: string;
}

export interface CasesPage {
  items: TestCase[];
  nextAfter: string | null;
}

@Injectable({ providedIn: 'root' })
export class DatasetsApi {
  private http = inject(HttpClient);

  list() {
    return this.http.get<Dataset[]>('/api/datasets');
  }
  create(name: string, description?: string) {
    return this.http.post<Dataset>('/api/datasets', { name, description });
  }
  remove(id: string) {
    return this.http.delete<{ deleted: boolean }>(`/api/datasets/${id}`);
  }
  addCases(id: string, cases: NewCase[]) {
    return this.http.post<{ added: number }>(`/api/datasets/${id}/cases`, { cases });
  }
  listCases(id: string, after?: string | null, limit = 50) {
    const params: Record<string, string> = { limit: String(limit) };
    if (after) params['after'] = after;
    return this.http.get<CasesPage>(`/api/datasets/${id}/cases`, { params });
  }
  removeCase(id: string, caseId: string) {
    return this.http.delete<{ deleted: boolean }>(`/api/datasets/${id}/cases/${caseId}`);
  }
}