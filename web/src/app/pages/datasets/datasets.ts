import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DatasetsApi, Dataset, NewCase, TestCase } from '../../core/datasets-api';

const CHUNK = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCases(text: string): { cases: NewCase[]; error?: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { cases: [], error: 'That is not valid JSON.' };
  }
  const list = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data['cases'])
      ? data['cases']
      : isRecord(data) && 'input' in data
        ? [data]
        : undefined;
  if (!Array.isArray(list) || list.length === 0) {
    return {
      cases: [],
      error: 'Expected a test case object, a non-empty array, or an object like {"cases": [...]}.',
    };
  }
  const cases: NewCase[] = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!isRecord(c) || typeof c['input'] !== 'string' || !c['input'].trim()) {
      return { cases: [], error: `Case ${i + 1}: "input" must be non-empty text.` };
    }
    const out: NewCase = { input: c['input'] };
    if (typeof c['expected'] === 'string') out.expected = c['expected'];
    if (Array.isArray(c['context'])) out.context = c['context'].map(String);
    if (Array.isArray(c['tags'])) out.tags = c['tags'].map(String);
    if (isRecord(c['metadata'])) {
      out.metadata = c['metadata'];
    }
    cases.push(out);
  }
  return { cases };
}

function messageOf(e: any): string {
  const m = e?.error?.message;
  if (Array.isArray(m)) return m.join('; ');
  return m || e?.message || 'Something went wrong.';
}

@Component({
  selector: 'app-datasets',
  standalone: true,
  template: `
    <h1>Datasets</h1>

    @if (error()) { <p class="msg err">{{ error() }}</p> }
    @if (notice()) { <p class="msg ok">{{ notice() }}</p> }

    <div class="layout">
      <section class="side">
        <h2>New dataset</h2>
        <input placeholder="Name" maxlength="100" [value]="name()"
               (input)="name.set($any($event.target).value)" />
        <input placeholder="Description (optional)" maxlength="500" [value]="description()"
               (input)="description.set($any($event.target).value)" />
        <button (click)="create()" [disabled]="busy() || !name().trim()">Create</button>

        <h2>Your datasets</h2>
        @if (datasets().length === 0) { <p class="muted">No datasets yet.</p> }
        @for (d of datasets(); track d.id) {
          <div class="item" [class.active]="selected()?.id === d.id" (click)="select(d)">
            <strong>{{ d.name }}</strong>
            <span class="muted">{{ d.caseCount }} cases</span>
          </div>
        }
      </section>

      <section class="main">
        @if (!selected()) {
          <p class="muted">Select or create a dataset.</p>
        } @else {
          <div class="head">
            <div>
              <h2>{{ selected()!.name }}</h2>
              <p class="muted">{{ selected()!.description }}</p>
            </div>
            <button class="danger" (click)="deleteDataset()" [disabled]="busy()">Delete dataset</button>
          </div>

          <h3>Add test cases</h3>
          <p class="muted">
            Paste a JSON array or a single test case object. Each case needs "input"; "expected",
            "context" (list), "tags" (list) and "metadata" are optional.
          </p>
          <textarea rows="8" spellcheck="false" [value]="json()"
                    (input)="json.set($any($event.target).value)"
                    placeholder='[{"input": "What is your refund window?", "expected": "30 days"}]'></textarea>
          <div class="row">
            <input type="file" accept=".json,application/json" (change)="onFile($event)" />
            <button (click)="addFromJson()" [disabled]="busy() || !json().trim()">Add cases</button>
          </div>

          <h3>Cases ({{ selected()!.caseCount }})</h3>
          @if (cases().length === 0) { <p class="muted">No test cases yet.</p> }
          @for (c of cases(); track c.id) {
            <div class="case">
              <div class="head">
                <div>
                  <div><b>Input:</b> {{ c.input }}</div>
                  @if (c.expected) { <div><b>Expected:</b> {{ c.expected }}</div> }
                  @if (c.context?.length) { <div class="muted">{{ c.context!.length }} context passage(s)</div> }
                  @if (c.tags?.length) { <div class="muted">Tags: {{ c.tags!.join(', ') }}</div> }
                </div>
                <button class="danger" (click)="deleteCase(c)" [disabled]="busy()">Delete</button>
              </div>
            </div>
          }
          @if (nextAfter()) {
            <button (click)="loadCases(false)" [disabled]="busy()">Load more</button>
          }
        }
      </section>
    </div>
  `,
  styles: [`
    .layout { display: grid; grid-template-columns: 280px 1fr; gap: 24px; }
    .side input, textarea { width: 100%; box-sizing: border-box; margin-bottom: 8px; }
    textarea { font-family: monospace; }
    .item { padding: 8px; border: 1px solid #ccc; border-radius: 6px; margin-bottom: 6px;
            cursor: pointer; display: flex; justify-content: space-between; }
    .item.active { border-color: #4f46e5; background: rgba(79, 70, 229, .08); }
    .case { border: 1px solid #ddd; border-radius: 6px; padding: 8px; margin-bottom: 6px; }
    .head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .row { display: flex; gap: 12px; align-items: center; margin: 8px 0 16px; }
    .muted { color: #777; font-size: .9em; }
    .msg { padding: 8px; border-radius: 6px; }
    .err { background: #fde8e8; color: #9b1c1c; }
    .ok { background: #e6f4ea; color: #1e6b34; }
    .danger { color: #b91c1c; }
    @media (max-width: 800px) { .layout { grid-template-columns: 1fr; } }
  `],
})
export class DatasetsPage implements OnInit {
  private api = inject(DatasetsApi);

  datasets = signal<Dataset[]>([]);
  selected = signal<Dataset | null>(null);
  cases = signal<TestCase[]>([]);
  nextAfter = signal<string | null>(null);
  busy = signal(false);
  error = signal('');
  notice = signal('');
  name = signal('');
  description = signal('');
  json = signal('');

  ngOnInit() {
    this.refresh();
  }

  private async run(fn: () => Promise<void>) {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(messageOf(e));
    } finally {
      this.busy.set(false);
    }
  }

  async refresh() {
    await this.run(async () => {
      const list = await firstValueFrom(this.api.list());
      this.datasets.set(list);
      const sel = this.selected();
      if (sel) this.selected.set(list.find((d) => d.id === sel.id) ?? null);
    });
  }

  create() {
    return this.run(async () => {
      const d = await firstValueFrom(this.api.create(this.name().trim(), this.description().trim() || undefined));
      this.name.set('');
      this.description.set('');
      this.notice.set(`Created "${d.name}".`);
      this.datasets.set(await firstValueFrom(this.api.list()));
      await this.select(d);
    });
  }

  async select(d: Dataset) {
    this.selected.set(d);
    this.notice.set('');
    await this.loadCases(true);
  }

  loadCases(reset: boolean) {
    const sel = this.selected();
    if (!sel) return Promise.resolve();
    return this.run(async () => {
      const page = await firstValueFrom(this.api.listCases(sel.id, reset ? null : this.nextAfter()));
      this.cases.set(reset ? page.items : [...this.cases(), ...page.items]);
      this.nextAfter.set(page.nextAfter);
    });
  }

  async onFile(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (file) this.json.set(await file.text());
  }

  addFromJson() {
    const sel = this.selected();
    if (!sel) return Promise.resolve();
    const { cases, error } = parseCases(this.json());
    if (error) {
      this.error.set(error);
      return Promise.resolve();
    }
    return this.run(async () => {
      let added = 0;
      for (let i = 0; i < cases.length; i += CHUNK) {
        const r = await firstValueFrom(this.api.addCases(sel.id, cases.slice(i, i + CHUNK)));
        added += r.added;
      }
      this.json.set('');
      this.notice.set(`Added ${added} test case(s).`);
      this.datasets.set(await firstValueFrom(this.api.list()));
      const fresh = this.datasets().find((d) => d.id === sel.id);
      if (fresh) this.selected.set(fresh);
      const page = await firstValueFrom(this.api.listCases(sel.id));
      this.cases.set(page.items);
      this.nextAfter.set(page.nextAfter);
    });
  }

  deleteDataset() {
    const sel = this.selected();
    if (!sel || !confirm(`Delete "${sel.name}" and all its test cases?`)) return Promise.resolve();
    return this.run(async () => {
      await firstValueFrom(this.api.remove(sel.id));
      this.selected.set(null);
      this.cases.set([]);
      this.nextAfter.set(null);
      this.notice.set(`Deleted "${sel.name}".`);
      this.datasets.set(await firstValueFrom(this.api.list()));
    });
  }

  deleteCase(c: TestCase) {
    const sel = this.selected();
    if (!sel || !confirm('Delete this test case?')) return Promise.resolve();
    return this.run(async () => {
      await firstValueFrom(this.api.removeCase(sel.id, c.id));
      this.cases.set(this.cases().filter((x) => x.id !== c.id));
      const list = await firstValueFrom(this.api.list());
      this.datasets.set(list);
      const fresh = list.find((d) => d.id === sel.id);
      if (fresh) this.selected.set(fresh);
    });
  }
}