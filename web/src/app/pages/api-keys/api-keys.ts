import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiKeysApi, type ApiKeyItem, type CreatedKey } from '../../core/api-keys-api';

@Component({
  selector: 'app-api-keys',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './api-keys.html',
})
export class ApiKeys {
  private api = inject(ApiKeysApi);
  private fb = inject(FormBuilder);

  keys = signal<ApiKeyItem[]>([]);
  loading = signal(true);
  creating = signal(false);
  error = signal('');
  newKey = signal<CreatedKey | null>(null);
  copied = signal(false);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
  });

  constructor() {
    this.load();
  }

  load() {
    this.api.list().subscribe({
      next: (list) => {
        this.keys.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load your keys.');
        this.loading.set(false);
      },
    });
  }

  create() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.creating.set(true);
    this.error.set('');

    this.api.create(this.form.getRawValue().name.trim()).subscribe({
      next: (created) => {
        this.newKey.set(created); // shown once
        this.copied.set(false);
        this.form.reset();
        this.creating.set(false);
        this.load();
      },
      error: () => {
        this.error.set('Could not create the key.');
        this.creating.set(false);
      },
    });
  }

  async copy() {
    const key = this.newKey()?.key;
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.error.set('Copy failed. Select the key and copy it manually.');
    }
  }

  dismiss() {
    this.newKey.set(null);
  }

  revoke(key: ApiKeyItem) {
    if (!confirm(`Revoke "${key.name}"? Apps using this key will stop working.`)) return;
    this.api.revoke(key._id).subscribe({
      next: () => this.load(),
      error: () => this.error.set('Could not revoke the key.'),
    });
  }
}