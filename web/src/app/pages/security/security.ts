import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

@Component({
  selector: 'app-security',
  imports: [ReactiveFormsModule],
  templateUrl: './security.html',
})
export class Security {
  private http = inject(HttpClient);
  private fb = inject(FormBuilder);

  enabled = signal<boolean | null>(null); // null = still loading
  qrCode = signal<string | null>(null);
  busy = signal(false);
  error = signal('');
  message = signal('');

  form = this.fb.nonNullable.group({
    otp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  constructor() {
    this.http.get<{ twoFactorEnabled?: boolean }>('/api/auth/me').subscribe({
      next: (me) => this.enabled.set(!!me.twoFactorEnabled),
      error: () => this.error.set('Could not load your security settings.'),
    });
  }

  startSetup() {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.http.post<{ qrCode: string }>('/api/auth/2fa/setup', {}).subscribe({
      next: (res) => {
        this.qrCode.set(res.qrCode);
        this.busy.set(false);
      },
      error: () => {
        this.error.set('Could not start setup.');
        this.busy.set(false);
      },
    });
  }

  enable() {
    this.send('/api/auth/2fa/enable', () => {
      this.enabled.set(true);
      this.qrCode.set(null);
      this.message.set('Two-factor authentication is now on.');
    });
  }

  disable() {
    if (!confirm('Turn off two-factor authentication?')) return;
    this.send('/api/auth/2fa/disable', () => {
      this.enabled.set(false);
      this.message.set('Two-factor authentication is now off.');
    });
  }

  private send(url: string, onSuccess: () => void) {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    this.http.post(url, { otp: this.form.getRawValue().otp }).subscribe({
      next: () => {
        this.form.reset();
        this.busy.set(false);
        onSuccess();
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(
          e.status === 400 ? 'That code is not valid. Try the latest one.' : 'Something went wrong.',
        );
      },
    });
  }
}