import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminProduct } from '../models/admin.model';
import { AdminService } from '../services/admin.service';

@Component({
  selector: 'app-admin-products',
  templateUrl: './admin-products.component.html',
  styleUrl: './admin-pages.component.scss',
})
export class AdminProductsComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected products: AdminProduct[] = [];
  protected search = '';
  protected status = '';
  protected loading = true;
  protected error = '';

  ngOnInit(): void {
    this.load();
  }

  protected setSearch(event: Event): void {
    this.search = (event.target as HTMLInputElement).value;
    this.load();
  }

  protected setStatus(event: Event): void {
    this.status = (event.target as HTMLSelectElement).value;
    this.load();
  }

  protected load(): void {
    this.loading = true;
    this.error = '';
    this.admin.getProducts({
      ...(this.search.trim() ? { search: this.search.trim() } : {}),
      ...(this.status ? { status: this.status } : {}),
    }).subscribe({
      next: (products) => {
        this.products = products;
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.error =
          error instanceof HttpErrorResponse
            ? (error.error?.error?.message ?? 'Could not load products.')
            : 'Could not load products.';
        this.changeDetector.markForCheck();
      },
    });
  }

  protected formatDate(value: string | null): string {
    if (!value) {
      return 'Not submitted';
    }
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
  }
}
