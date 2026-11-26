import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ManagerProductSummary } from '../models/manager.model';
import { ManagerApiService } from '../services/manager-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-manager-products',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">READ-ONLY CATALOGUE</span><h1>{{ heading }}</h1><p>Search products and view their sustainability and verification information.</p></div></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      <section class="verifier-panel">
        <div class="verifier-toolbar">
          <input aria-label="Search products" placeholder="Search product, category or supplier" [value]="search" (input)="setSearch($event)">
          <select aria-label="Filter product status" [value]="status" (change)="setStatus($event)">
            <option value="">All statuses</option>
            @for (option of statusOptions; track option.value) { <option [value]="option.value">{{ option.label }}</option> }
          </select>
        </div>
        @if (loading) { <div class="verifier-empty" role="status">Loading product catalogue…</div> }
        @else if (!filteredProducts.length) { <div class="verifier-empty">{{ products.length ? 'No products match your search or status filter.' : 'No products are available in this catalogue.' }}</div> }
        @else { <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Product</th><th>Category</th><th>Supplier/company</th><th>Submitted</th><th>Updated</th><th>Status</th><th></th></tr></thead><tbody>
          @for (product of filteredProducts; track product.id) {
            <tr><td>{{ product.name }}</td><td>{{ product.category }}</td><td>{{ product.supplier }}</td><td>{{ product.submittedAt ? (product.submittedAt | date:'mediumDate') : '—' }}</td><td>{{ product.updatedAt ? (product.updatedAt | date:'mediumDate') : '—' }}</td><td><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></td><td><a [routerLink]="['/manager/products', product.id]">View details</a></td></tr>
          }
        </tbody></table></div> }
      </section>
    </section>
  `,
  styleUrl: './verifier-products.component.scss',
})
export class ManagerProductsComponent implements OnInit {
  private readonly api = inject(ManagerApiService);
  private readonly route = inject(ActivatedRoute);
  protected readonly routeStatus = this.route.snapshot.data['status'] as string | undefined;
  protected status = this.routeStatus ?? '';
  protected search = '';
  protected loading = true;
  protected error = '';
  protected products: ManagerProductSummary[] = [];
  protected readonly statusOptions = [
    { value: 'ACCEPTED', label: 'Accepted' },
    { value: 'REJECTED', label: 'Rejected' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'UNDER_REVIEW', label: 'Under review' },
    { value: 'REVISION_REQUIRED', label: 'Revision required' },
  ];
  protected readonly heading = typeof this.route.snapshot.data['title'] === 'string'
    ? this.route.snapshot.data['title'] as string
    : this.routeStatus
    ? `${this.statusOptions.find((option) => option.value === this.routeStatus)?.label ?? 'Product'} products`
    : 'Product catalogue';

  protected get filteredProducts(): ManagerProductSummary[] {
    const query = this.search.trim().toLowerCase();
    return this.products.filter((product) =>
      (!this.status || product.status === this.status) &&
      (!query || `${product.name} ${product.category} ${product.supplier}`.toLowerCase().includes(query)),
    );
  }

  ngOnInit(): void {
    this.api.getProducts().subscribe({
      next: (products) => { this.products = products; this.loading = false; },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'Could not load the product catalogue.');
        this.loading = false;
      },
    });
  }

  protected setSearch(event: Event): void {
    this.search = (event.target as HTMLInputElement).value;
  }

  protected setStatus(event: Event): void {
    this.status = (event.target as HTMLSelectElement).value;
  }
}
