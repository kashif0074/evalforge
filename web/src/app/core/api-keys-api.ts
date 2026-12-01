import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface ApiKeyItem {
  _id: string; // the list endpoint returns Mongo's _id
  name: string;
  prefix: string;
  revoked: boolean;
  lastUsedAt?: string;
  createdAt: string;
}

export interface CreatedKey {
  id: string;
  name: string;
  prefix: string;
  key: string; // full key, only returned at creation
}

@Injectable({ providedIn: 'root' })
export class ApiKeysApi {
  private http = inject(HttpClient);

  list() {
    return this.http.get<ApiKeyItem[]>('/api/api-keys');
  }
  create(name: string) {
    return this.http.post<CreatedKey>('/api/api-keys', { name });
  }
  revoke(id: string) {
    return this.http.delete<{ revoked: boolean }>(`/api/api-keys/${id}`);
  }
}