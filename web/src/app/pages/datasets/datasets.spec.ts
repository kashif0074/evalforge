import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Dataset, DatasetsApi, NewCase, TestCase } from '../../core/datasets-api';
import { DatasetsPage } from './datasets';

describe('DatasetsPage', () => {
  it('creates datasets, validates pasted cases, and adds cases from a file', async () => {
    let dataset: Dataset | null = null;
    let cases: TestCase[] = [];
    const api = {
      list: vi.fn(() => of(dataset ? [{ ...dataset }] : [])),
      create: vi.fn((name: string, description?: string) => {
        if (dataset?.name === name) {
          return throwError(() => ({ error: { message: 'A dataset with this name already exists' } }));
        }
        dataset = { id: 'dataset-1', name, description, caseCount: cases.length };
        return of({ ...dataset });
      }),
      listCases: vi.fn(() => of({ items: [...cases], nextAfter: null })),
      addCases: vi.fn((_id: string, items: NewCase[]) => {
        cases = [
          ...cases,
          ...items.map((item, index) => ({ ...item, id: `case-${cases.length + index + 1}` })),
        ];
        if (dataset) dataset = { ...dataset, caseCount: cases.length };
        return of({ added: items.length });
      }),
      remove: vi.fn(() => of({ deleted: true })),
      removeCase: vi.fn(() => of({ deleted: true })),
    };

    await TestBed.configureTestingModule({
      imports: [DatasetsPage],
      providers: [{ provide: DatasetsApi, useValue: api }],
    }).compileComponents();

    const fixture = TestBed.createComponent(DatasetsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;

    page.name.set('UI test');
    await page.create();
    expect(page.datasets()).toHaveLength(1);
    expect(page.selected()?.caseCount).toBe(0);

    page.name.set('UI test');
    await page.create();
    expect(page.error()).toBe('A dataset with this name already exists');

    const batch = [
      {
        input: 'What is your refund window?',
        expected: '30 days',
        context: ['Refunds are accepted within 30 days of purchase.'],
        tags: ['refunds'],
      },
      { input: 'Do you ship internationally?', expected: 'Yes, to 40 countries' },
      { input: 'How do I reset my password?', expected: 'Use the Forgot password link' },
    ];
    page.json.set(JSON.stringify(batch));
    await page.addFromJson();
    expect(page.notice()).toBe('Added 3 test case(s).');
    expect(page.selected()?.caseCount).toBe(3);
    expect(page.cases()).toHaveLength(3);
    expect(page.cases()[0].context).toEqual(batch[0].context);
    expect(page.cases()[0].tags).toEqual(batch[0].tags);

    const addCallsBeforeValidation = api.addCases.mock.calls.length;
    page.json.set('[{"input": ""}]');
    await page.addFromJson();
    expect(page.error()).toContain('"input"');
    expect(api.addCases).toHaveBeenCalledTimes(addCallsBeforeValidation);

    page.json.set('not json');
    await page.addFromJson();
    expect(page.error()).toBe('That is not valid JSON.');
    expect(api.addCases).toHaveBeenCalledTimes(addCallsBeforeValidation);

    const file = new File([JSON.stringify(batch)], 'cases.json', { type: 'application/json' });
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: { files: [file] } });
    await page.onFile(event);
    await page.addFromJson();
    expect(page.notice()).toBe('Added 3 test case(s).');
    expect(page.selected()?.caseCount).toBe(6);
    expect(page.cases()).toHaveLength(6);
  });
});
