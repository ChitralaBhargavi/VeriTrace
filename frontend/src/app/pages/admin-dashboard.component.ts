import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AdminDashboard } from '../models/admin.model';
import { AdminService } from '../services/admin.service';
import { RoleAnalyticsDashboardComponent } from '../components/role-analytics-dashboard.component';

@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, RoleAnalyticsDashboardComponent],
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-pages.component.scss',
})
export class AdminDashboardComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected data: AdminDashboard | null = null;
  protected loading = true;
  protected error = '';

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading = true;
    this.error = '';
    this.admin.getDashboard().subscribe({
      next: (data) => {
        this.data = data;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.error = this.getError(error);
        this.loading = false;
        this.changeDetector.markForCheck();
      },
    });
  }

  protected formatDate(value: string): string {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
  }

  private getError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      return error.error?.error?.message ?? 'Could not load the dashboard. Try again.';
    }
    return 'Could not load the dashboard. Try again.';
  }
}
