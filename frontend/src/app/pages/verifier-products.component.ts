import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { VerifierProductSummary } from '../models/verifier.model';
import { VerifierApiService } from '../services/verifier-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-verifier-products',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">PRODUCT REVIEW QUEUE</span><h1>{{ heading }}</h1><p>{{ description }}</p></div></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      <section class="verifier-panel">
        <div class="verifier-toolbar"><input aria-label="Search products" placeholder="Search product or supplier" [value]="search" (input)="setSearch($event)"><select aria-label="Filter product status" [value]="status" (change)="setStatus($event)"><option value="">All submitted statuses</option>@for (item of statusOptions; track item) { <option [value]="item">{{ item === 'REVIEW_QUEUE' ? 'PENDING REVIEWS' : item.replaceAll('_', ' ') }}</option> }</select></div>
        @if (loading) { <div class="verifier-empty">Loading submitted products…</div> }
        @else if (filteredProducts.length === 0) { <div class="verifier-empty">{{ products.length ? 'No products match this filter.' : 'No products in this verification queue.' }}</div> }
        @else { <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Product</th><th>Supplier</th><th>Category</th><th>Submitted</th><th>Status</th><th></th></tr></thead><tbody>
          @for (product of filteredProducts; track product.id) { <tr><td>{{ product.name }}</td><td>{{ product.supplier }}</td><td>{{ product.category }}</td><td>{{ product.submittedAt ? (product.submittedAt | date:'mediumDate') : '—' }}</td><td><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></td><td><a [routerLink]="['/verifier/products', product.id]">{{ isReviewable(product.status) ? 'Open review' : 'View record' }}</a></td></tr> }
        </tbody></table></div> }
      </section>
    </section>
  `,
  styleUrl: './verifier-products.component.scss',
})
export class VerifierProductsComponent implements OnInit {
  private readonly api = inject(VerifierApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly routeStatus = this.route.snapshot.data['status'] as string | undefined;
  protected status = this.routeStatus ?? '';
  protected search = '';
  protected loading = true;
  protected error = '';
  protected products: VerifierProductSummary[] = [];
  protected readonly statusOptions = ['REVIEW_QUEUE', 'PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'];
  protected readonly heading = this.routeStatus === 'REVIEW_QUEUE' ? 'Pending reviews'
    : this.routeStatus === 'ACCEPTED' ? 'Accepted products'
      : this.routeStatus === 'REJECTED' ? 'Rejected products'
        : this.routeStatus === 'REVISION_REQUIRED' ? 'Revision requests'
          : 'Submitted products';
  protected readonly description = this.routeStatus
    ? this.routeStatus === 'REVIEW_QUEUE'
      ? 'Products awaiting a verifier decision or currently being reviewed.'
      : `Products with ${this.routeStatus.replaceAll('_', ' ').toLowerCase()} status.`
    : 'Open products in the review queue to inspect claims and supporting evidence.';

  protected get filteredProducts(): VerifierProductSummary[] {
    const query = this.search.trim().toLowerCase();
    return this.products.filter((product) =>
      (!this.status ||
        (this.status === 'REVIEW_QUEUE'
          ? product.status === 'PENDING' || product.status === 'UNDER_REVIEW'
          : product.status === this.status)) &&
      (!query || `${product.name} ${product.supplier} ${product.category}`.toLowerCase().includes(query)),
    );
  }

  ngOnInit(): void {
    this.api.getProducts(this.routeStatus).subscribe({
      next: (products) => { this.products = products; this.loading = false; },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load submitted products.'); this.loading = false; },
    });
  }

  protected setSearch(event: Event): void { this.search = (event.target as HTMLInputElement).value; }
  protected setStatus(event: Event): void { this.status = (event.target as HTMLSelectElement).value; }
  protected isReviewable(status: string): boolean { return status === 'PENDING' || status === 'UNDER_REVIEW'; }
}
