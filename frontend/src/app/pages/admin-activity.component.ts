import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminActivity } from '../models/admin.model';
import { AdminService } from '../services/admin.service';

@Component({
  selector: 'app-admin-activity',
  templateUrl: './admin-activity.component.html',
  styleUrl: './admin-pages.component.scss',
})
export class AdminActivityComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected activities: AdminActivity[] = [];
  protected loading = true;
  protected error = '';

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading = true;
    this.error = '';
    this.admin.getActivity().subscribe({
      next: (activities) => {
        this.activities = activities;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.error =
          error instanceof HttpErrorResponse
            ? (error.error?.error?.message ?? 'Could not load activity.')
            : 'Could not load activity.';
        this.changeDetector.markForCheck();
      },
    });
  }

  protected formatDate(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  protected eventLabel(type: AdminActivity['type']): string {
    const labels: Record<AdminActivity['type'], string> = {
      SUPPLIER_REGISTERED: 'New supplier registration',
      ACCOUNT_APPROVED: 'Account approved',
      ACCOUNT_REJECTED: 'Account rejected',
      VERIFIER_CREATED: 'Verifier account created',
      MANAGER_CREATED: 'Manager account created',
      ACCOUNT_ACTIVATED: 'Account activated',
      ACCOUNT_DEACTIVATED: 'Account deactivated',
    };
    return labels[type];
  }
}
