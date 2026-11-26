import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AccountStatus, ApiUserRole } from '../models/auth.model';
import { AdminUser, RegistrationDetails } from '../models/admin.model';
import { AdminService } from '../services/admin.service';

type AdminUserSection = 'registrations' | 'suppliers' | 'verifiers' | 'managers';

const sectionInfo: Record<AdminUserSection, { title: string; description: string; role: ApiUserRole }> = {
  registrations: {
    title: 'User registrations',
    description: 'Review supplier account requests before granting access to the platform.',
    role: 'SUPPLIER',
  },
  suppliers: {
    title: 'Suppliers',
    description: 'Search supplier accounts and manage their platform access.',
    role: 'SUPPLIER',
  },
  verifiers: {
    title: 'Third-Party Verifiers',
    description: 'Manage independent verifier accounts and their access.',
    role: 'THIRD_PARTY_VERIFIER',
  },
  managers: {
    title: 'Sustainability Managers',
    description: 'Manage read-only sustainability workspace accounts.',
    role: 'SUSTAINABILITY_MANAGER',
  },
};

@Component({
  selector: 'app-admin-users',
  imports: [ReactiveFormsModule],
  templateUrl: './admin-users.component.html',
  styleUrl: './admin-pages.component.scss',
})
export class AdminUsersComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  protected readonly section: AdminUserSection =
    this.route.snapshot.data['adminSection'] as AdminUserSection;
  protected readonly info = sectionInfo[this.section];
  protected users: AdminUser[] = [];
  protected loading = true;
  protected saving = false;
  protected loadError = '';
  protected message = '';
  protected isError = false;
  protected selectedUser: AdminUser | null = null;
  protected selectedDetails: RegistrationDetails | null = null;
  protected search = '';
  protected statusFilter: AccountStatus | '' = '';
  protected applicationStatusFilter: 'PENDING' | 'APPROVED' | 'REJECTED' | '' = 'PENDING';
  protected applicationRoleFilter: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | '' = '';
  protected readonly createForm = this.formBuilder.nonNullable.group({
    fullName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  ngOnInit(): void {
    this.load();
  }

  protected get isRegistrationQueue(): boolean {
    return this.section === 'registrations';
  }

  protected get canCreateUser(): boolean {
    return this.section === 'verifiers' || this.section === 'managers';
  }

  protected setSearch(event: Event): void {
    this.search = (event.target as HTMLInputElement).value;
    this.load();
  }

  protected setStatus(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (this.isRegistrationQueue) {
      this.applicationStatusFilter = value as 'PENDING' | 'APPROVED' | 'REJECTED' | '';
    } else {
      this.statusFilter = value as AccountStatus | '';
    }
    this.load();
  }

  protected setApplicationRole(event: Event): void {
    this.applicationRoleFilter = (event.target as HTMLSelectElement).value as 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | '';
    this.load();
  }

  protected load(): void {
    this.loading = true;
    this.loadError = '';
    const request = this.isRegistrationQueue
      ? this.admin.getRegistrations({
          ...(this.search.trim() ? { search: this.search.trim() } : {}),
          ...(this.applicationStatusFilter ? { status: this.applicationStatusFilter } : {}),
          ...(this.applicationRoleFilter ? { role: this.applicationRoleFilter } : {}),
        })
      : this.admin.getUsers({
          role: this.info.role,
          ...(this.search.trim() ? { search: this.search.trim() } : {}),
          ...(this.statusFilter ? { accountStatus: this.statusFilter } : {}),
        });
    request.subscribe({
      next: (users) => {
        this.users = users;
        this.loading = false;
        if (this.selectedUser) {
          this.selectedUser = users.find((user) => user.id === this.selectedUser?.id) ?? null;
        }
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.loadError = this.errorMessage(error, 'Could not load user accounts.');
        this.changeDetector.markForCheck();
      },
    });
  }

  protected openDetails(user: AdminUser): void {
    if (this.selectedUser?.id === user.id) {
      this.selectedUser = null;
      this.selectedDetails = null;
      return;
    }
    this.selectedUser = user;
    this.selectedDetails = null;
    if (this.isRegistrationQueue) {
      this.admin.getRegistrationDetails(user.id).subscribe({
        next: (details) => {
          if (this.selectedUser?.id === user.id) this.selectedDetails = details;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          this.isError = true;
          this.message = this.errorMessage(error, 'Could not load application details.');
          this.changeDetector.markForCheck();
        },
      });
    }
  }

  protected review(user: AdminUser, action: 'approve' | 'reject'): void {
    const decision = action === 'approve' ? 'Approve' : 'Reject';
    let rejectionReason = '';
    if (action === 'reject') {
      rejectionReason = window.prompt(`Enter the required rejection reason for ${user.fullName}:`, '')?.trim() ?? '';
      if (!rejectionReason) {
        this.isError = true;
        this.message = 'A rejection reason is required.';
        return;
      }
    } else if (!window.confirm(`${decision} the registration for ${user.fullName}?`)) {
      return;
    }

    this.saving = true;
    const internalReviewNote = window.prompt('Optional internal review note:', '')?.trim() ?? '';
    const request = action === 'approve'
      ? this.admin.approveUser(user.id, internalReviewNote)
      : this.admin.rejectUser(user.id, rejectionReason, internalReviewNote);
    request.subscribe({
      next: (result) => {
        this.saving = false;
        this.message = result.message;
        this.isError = false;
        this.changeDetector.markForCheck();
        this.load();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.isError = true;
        this.message = this.errorMessage(error, 'Could not update this registration.');
        this.changeDetector.markForCheck();
      },
    });
  }

  protected toggleStatus(user: AdminUser): void {
    const nextStatus = user.accountStatus === 'DISABLED' ? 'APPROVED' : 'DISABLED';
    const action = nextStatus === 'APPROVED' ? 'Activate' : 'Deactivate';
    if (!window.confirm(`${action} the account for ${user.fullName}?`)) {
      return;
    }

    this.saving = true;
    this.admin.setUserStatus(user.id, nextStatus).subscribe({
      next: (result) => {
        this.saving = false;
        this.message = result.message;
        this.isError = false;
        this.changeDetector.markForCheck();
        this.load();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.isError = true;
        this.message = this.errorMessage(error, 'Could not update this account.');
        this.changeDetector.markForCheck();
      },
    });
  }

  protected createAccount(): void {
    this.message = '';
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid) {
      return;
    }

    const role =
      this.section === 'verifiers' ? 'THIRD_PARTY_VERIFIER' : 'SUSTAINABILITY_MANAGER';
    this.saving = true;
    this.admin.createManagedUser({ ...this.createForm.getRawValue(), role }).subscribe({
      next: (result) => {
        this.saving = false;
        this.message = result.message;
        this.isError = false;
        this.createForm.reset();
        this.changeDetector.markForCheck();
        this.load();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.isError = true;
        this.message = this.errorMessage(error, 'Could not create this account.');
        this.changeDetector.markForCheck();
      },
    });
  }

  protected formatDate(value: string): string {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
  }

  protected get registrationFields(): Array<{ label: string; value: string }> {
    const profile = this.selectedDetails?.application.profile;
    if (!profile) return [];
    return Object.entries(profile).flatMap(([key, value]) => {
      if (value === undefined || value === null || value === '') return [];
      const label = key.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
      return [{ label, value: String(value) }];
    });
  }

  protected openRegistrationDocument(documentId: string, fileName: string): void {
    if (!this.selectedUser) return;
    this.admin.downloadRegistrationDocument(this.selectedUser.id, documentId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (error: unknown) => {
        this.isError = true;
        this.message = this.errorMessage(error, 'Could not download the application document.');
        this.changeDetector.markForCheck();
      },
    });
  }

  private errorMessage(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse
      ? (error.error?.error?.message ?? fallback)
      : fallback;
  }
}
