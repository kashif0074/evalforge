
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
})
export class Login {
  private fb = inject(FormBuilder);
  private auth = inject(Auth);
  private router = inject(Router);

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    otp: [''],
  });

  loading = signal(false);
  error = signal('');
  otpRequired = signal(false);

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password, otp } = this.form.getRawValue();

    if (this.otpRequired() && !/^\d{6}$/.test(otp)) {
      this.error.set('Enter the 6-digit code from your authenticator app.');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.auth.login(email, password, this.otpRequired() ? otp : undefined).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigateByUrl('/app/dashboard');
      },
      error: (e) => {
        this.loading.set(false);
        const message = e.error?.message;

        if (e.status === 401 && message === 'OTP required') {
          this.otpRequired.set(true);
        } else if (e.status === 400 && message === 'Invalid OTP') {
          this.error.set('That code is not valid. Try the latest one.');
        } else if (e.status === 401) {
          this.error.set('Invalid email or password');
        } else if (e.status === 429) {
          this.error.set('Too many attempts. Wait a minute and try again.');
        } else {
          this.error.set('Something went wrong. Please try again.');
        }
      },
    });
  }
}
