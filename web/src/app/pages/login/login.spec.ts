import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Auth } from '../../core/auth';
import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let auth: { login: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(async () => {
    auth = { login: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), { provide: Auth, useValue: auth }],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('asks for an OTP after password verification and submits it on retry', () => {
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    auth.login
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: { message: 'OTP required' } })),
      )
      .mockReturnValueOnce(
        throwError(() => ({ status: 400, error: { message: 'Invalid OTP' } })),
      )
      .mockReturnValueOnce(of({ accessToken: 'access', refreshToken: 'refresh' }));

    component.form.setValue({
      email: 'person@example.com',
      password: 'correct-password',
      otp: '',
    });
    component.submit();

    expect(component.otpRequired()).toBe(true);
    expect(auth.login).toHaveBeenLastCalledWith(
      'person@example.com',
      'correct-password',
      undefined,
    );

    component.form.controls.otp.setValue('123456');
    component.submit();
    expect(component.error()).toBe('That code is not valid. Try the latest one.');

    component.form.controls.otp.setValue('654321');
    component.submit();
    expect(auth.login).toHaveBeenLastCalledWith(
      'person@example.com',
      'correct-password',
      '654321',
    );
    expect(router.navigateByUrl).toHaveBeenCalledWith('/app/dashboard');
  });
});
