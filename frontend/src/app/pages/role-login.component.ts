import { Component, DestroyRef, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiUserRole } from '../models/auth.model';
import { RoleDefinition } from '../models/role.model';
import { RoleNavigationService } from '../services/role-navigation.service';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-role-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './role-login.component.html',
  styleUrl: './role-login.component.scss',
})
export class RoleLoginComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly role: RoleDefinition = inject(RoleNavigationService).getRoleFromRoute(
    this.route.snapshot.data['role'],
  );
  protected readonly demoRoles = [
    { key: 'admin', label: 'Login as Organization Admin' },
    { key: 'supplier', label: 'Login as Supplier' },
    { key: 'verifier', label: 'Login as Third-Party Verifier' },
    { key: 'manager', label: 'Login as Sustainability Manager' },
  ] as const;
  protected notice = '';
  protected readonly loginForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (params.get('demo') !== 'true') return;

      this.auth.getDemoAccounts().subscribe({
        next: (accounts) => {
          const credentials = accounts[this.role.apiRole];
          this.loginForm.patchValue(credentials);
        },
        error: () => {
          this.notice = 'Demo login is unavailable. Check the local backend demo configuration.';
        },
      });
    });
  }

  protected onSubmit(): void {
    this.notice = '';
    this.loginForm.markAllAsTouched();
    if (this.loginForm.invalid) {
      return;
    }

    this.auth.login(this.loginForm.getRawValue()).subscribe({
      next: (result) => {
        const dashboardPath: Record<ApiUserRole, string> = {
          ORGANIZATION_ADMIN: '/admin',
          SUPPLIER: '/supplier',
          THIRD_PARTY_VERIFIER: '/verifier',
          SUSTAINABILITY_MANAGER: '/manager',
        };
        void this.router.navigateByUrl(dashboardPath[result.user.role]);
      },
      error: (error: unknown) => {
        const response = error instanceof HttpErrorResponse ? error : null;
        const code = response?.error?.error?.code as string | undefined;
        const messages: Record<string, string> = {
          ACCOUNT_PENDING: `Your ${this.role.shortTitle} account is pending Organization Admin approval.`,
          ACCOUNT_REJECTED: 'Your account was rejected. Please contact your Organization Admin.',
          ACCOUNT_DISABLED: 'Your account is disabled. Please contact your Organization Admin.',
          INVALID_CREDENTIALS: 'Email or password is incorrect.',
          ROLE_MISMATCH: 'This account does not belong to the selected workspace.',
        };
        this.notice =
          messages[code ?? ''] ??
          (response?.status === 0
            ? 'Unable to reach VeriTrace. Check that the backend is running and try again.'
            : response?.error?.error?.message ?? 'Sign-in failed. Please try again.');
      },
    });
  }
}
