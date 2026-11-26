import { Component, OnInit, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { SupplierProduct } from '../models/supplier.model';
import { SupplierApiService } from '../services/supplier-api.service';
import { supplierErrorMessage } from './supplier-page-utils';

@Component({
  selector: 'app-supplier-products',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">{{ statusOnly ? 'SUBMISSION STATUS' : 'PRODUCT MANAGEMENT' }}</span><h1>{{ statusOnly ? 'Submission status' : 'My products' }}</h1><p>{{ statusOnly ? 'Follow current product review statuses and any verifier remarks.' : 'Manage product records and prepare eligible drafts for independent verification.' }}</p></div>
        @if (!statusOnly) { <a class="supplier-button" routerLink="/supplier/products/new">+ Add new product</a> }
      </header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      <section class="supplier-panel">
        <div class="supplier-toolbar"><input aria-label="Search products" placeholder="Search product name or category" [value]="search" (input)="setSearch($event)"><select aria-label="Filter by product status" [value]="status" (change)="setStatus($event)"><option value="">All statuses</option>@for (option of statuses; track option) { <option [value]="option">{{ option.replace('_', ' ') }}</option> }</select></div>
        @if (loading) { <div class="supplier-empty">Loading your products…</div> }
        @else if (filteredProducts.length === 0) { <div class="supplier-empty">{{ products.length ? 'No products match these filters.' : 'No products have been created yet.' }}</div> }
        @else {
          <div class="supplier-table-wrap"><table class="supplier-table">
            <thead><tr><th>Product</th><th>Category</th><th>Status</th><th>Last updated</th><th>Verifier remarks</th><th>Actions</th></tr></thead>
            <tbody>@for (product of filteredProducts; track product.id) {
              <tr><td><a [routerLink]="['/supplier/products', product.id]">{{ product.name }}</a></td><td>{{ product.category }}</td><td><span class="supplier-status" [attr.data-status]="product.status">{{ product.status.replace('_', ' ') }}</span></td><td>{{ product.updatedAt | date:'mediumDate' }}</td><td>{{ product.verifierRemarks || '—' }}</td><td><div class="supplier-actions"><a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id]">Details</a>@if (canEdit(product)) { <a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'edit']">Edit</a><button type="button" class="supplier-button danger" (click)="remove(product)">Delete</button> }</div></td></tr>
            }</tbody>
          </table></div>
        }
      </section>
    </section>
  `,
  styleUrl: './supplier-products.component.scss',
})
export class SupplierProductsComponent implements OnInit {
  private readonly supplierApi = inject(SupplierApiService);
  protected readonly statusOnly = inject(ActivatedRoute).snapshot.data['statusOnly'] === true;
  protected readonly statuses = ['DRAFT', 'PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'];
  protected products: SupplierProduct[] = [];
  protected search = '';
  protected status = '';
  protected loading = true;
  protected error = '';

  protected get filteredProducts(): SupplierProduct[] {
    const query = this.search.trim().toLowerCase();
    return this.products.filter((product) =>
      (!this.status || product.status === this.status) &&
      (!query || `${product.name} ${product.category}`.toLowerCase().includes(query)),
    );
  }

  ngOnInit(): void { this.load(); }

  protected canEdit(product: SupplierProduct): boolean {
    return product.status === 'DRAFT' || product.status === 'REVISION_REQUIRED';
  }

  protected setSearch(event: Event): void { this.search = (event.target as HTMLInputElement).value; }
  protected setStatus(event: Event): void { this.status = (event.target as HTMLSelectElement).value; }

  protected remove(product: SupplierProduct): void {
    if (!this.canEdit(product) || !window.confirm(`Delete draft "${product.name}"? This cannot be undone.`)) return;
    this.supplierApi.deleteProduct(product.id).subscribe({
      next: () => { this.products = this.products.filter((item) => item.id !== product.id); },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not delete the product.'); },
    });
  }

  private load(): void {
    this.supplierApi.getProducts().subscribe({
      next: (products) => { this.products = products; this.loading = false; },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load your products.'); this.loading = false; },
    });
  }
}
