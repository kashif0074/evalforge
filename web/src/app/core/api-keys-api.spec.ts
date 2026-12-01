import { TestBed } from '@angular/core/testing';

import { ApiKeysApi } from './api-keys-api';

describe('ApiKeysApi', () => {
  let service: ApiKeysApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ApiKeysApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
