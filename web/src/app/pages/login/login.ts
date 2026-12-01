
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
  });

  loading = signal(false);
  error = signal('');

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.error.set('');

    const { email, password } = this.form.getRawValue();

    this.auth.login(email, password).subscribe({
      next: () => {
        this.loading.set(false);

        this.router.navigate(['/app/dashboard']).then((ok) => {
          if (!ok) {
            console.error('Navigation to /app/dashboard failed');
          }
        }).catch((err) => {
          console.error('Navigation error:', err);
        });
      },

      error: (e) => {
        this.loading.set(false);

        this.error.set(
          e.status === 401
            ? 'Invalid email or password'
            : 'Something went wrong. Please try again.'
        );
      },
    });
  }
}
