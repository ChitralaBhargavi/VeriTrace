import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { SustainabilityClaim } from '../models/sustainability-claim.model';
import { SupplierApiService } from '../services/supplier-api.service';
import { supplierErrorMessage } from './supplier-page-utils';

interface ProductClaims {
  productId: string;
  productName: string;
  claims: SustainabilityClaim[];
}

@Component({
  selector: 'app-supplier-claims',
  imports: [RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">SUSTAINABILITY CLAIMS</span><h1>Claims across your products</h1><p>Review claim status and manage claims from the associated product draft.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      <section class="supplier-panel">
        @if (loading) { <div class="supplier-empty">Loading product claims…</div> }
        @else if (claimRows.length === 0) { <div class="supplier-empty">No sustainability claims yet. Add claims from a product detail page.</div> }
        @else { <div class="supplier-table-wrap"><table class="supplier-table"><thead><tr><th>Claim</th><th>Product</th><th>Category</th><th>Status</th><th>Evidence</th><th></th></tr></thead><tbody>
          @for (row of claimRows; track row.claim.id) { <tr><td><strong>{{ row.claim.title }}</strong><br><span class="supplier-muted">{{ row.claim.description }}</span></td><td>{{ row.productName }}</td><td>{{ row.claim.category }}</td><td><span class="supplier-status" [attr.data-status]="row.claim.status">{{ row.claim.status }}</span></td><td>{{ row.claim.requiresEvidence ? 'Required' : 'Optional' }}</td><td><a class="supplier-button secondary" [routerLink]="['/supplier/products', row.productId]">Open product</a></td></tr> }
        </tbody></table></div> }
      </section>
    </section>
  `,
  styleUrl: './supplier-claims.component.scss',
})
export class SupplierClaimsComponent implements OnInit {
  private readonly supplierApi = inject(SupplierApiService);
  protected loading = true;
  protected error = '';
  protected claimRows: Array<{ claim: SustainabilityClaim; productId: string; productName: string }> = [];

  ngOnInit(): void {
    this.supplierApi.getProducts().subscribe({
      next: (products) => {
        if (products.length === 0) { this.loading = false; return; }
        forkJoin(products.map((product) => this.supplierApi.getProduct(product.id))).subscribe({
          next: (details) => {
            this.claimRows = details.flatMap((product) =>
              product.claims.map((claim) => ({ claim, productId: product.id, productName: product.name })),
            );
            this.loading = false;
          },
          error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load sustainability claims.'); this.loading = false; },
        });
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load products.'); this.loading = false; },
    });
  }
}
