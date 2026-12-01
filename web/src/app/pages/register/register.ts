
import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirm')?.value;

  return password === confirm ? null : { mismatch: true };
}

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './register.html',
})
export class Register {
  private fb = inject(FormBuilder);
  private auth = inject(Auth);
  private router = inject(Router);

  form = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(10)]],
      confirm: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  loading = signal(false);
  error = signal('');

  submit() {
    console.log('1. submitting');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.error.set('');

    const { email, password } = this.form.getRawValue();

    this.auth.register(email, password).subscribe({
      next: () => {
        console.log('2. register OK, navigating');

        this.loading.set(false);

        this.router
          .navigateByUrl('/app/dashboard')
          .then((ok) => {
            console.log('3. navigation result:', ok);

            if (!ok) {
              this.error.set('Registration successful, but navigation failed.');
            }
          })
          .catch((e) => {
            console.error('NAV ERROR:', e);
            this.error.set('Registration successful, but navigation failed.');
          });
      },

      error: (e) => {
        console.error('REGISTER ERROR:', e);

        this.loading.set(false);

        this.error.set(
          e.status === 409
            ? 'This email is already registered.'
            : e.status === 400
              ? 'Please check your details.'
              : 'Something went wrong. Please try again.',
        );
      },
    });
  }
}
