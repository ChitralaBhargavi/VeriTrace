import { Component, OnInit, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SupplierDashboard } from '../models/supplier.model';
import { SupplierApiService } from '../services/supplier-api.service';
import { supplierErrorMessage } from './supplier-page-utils';
import { RoleAnalyticsDashboardComponent } from '../components/role-analytics-dashboard.component';

@Component({
  selector: 'app-supplier-dashboard',
  imports: [DatePipe, RouterLink, RoleAnalyticsDashboardComponent],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading">
        <div>
          <span class="supplier-eyebrow">SUPPLIER WORKSPACE</span>
          <h1>Product overview</h1>
          <p>Prepare product information, supporting evidence and independent review submissions.</p>
        </div>
        <a class="supplier-button" routerLink="/supplier/products/new">+ Add new product</a>
      </header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (loading) {
        <div class="supplier-empty">Loading your product information…</div>
      } @else if (dashboard) {
        <div class="supplier-grid">
          <article class="supplier-stat"><span>Total products</span><strong>{{ dashboard.counts.totalProducts }}</strong></article>
          <article class="supplier-stat"><span>Draft products</span><strong>{{ dashboard.counts.draftProducts }}</strong></article>
          <article class="supplier-stat"><span>Pending verification</span><strong>{{ dashboard.counts.pendingVerification }}</strong></article>
          <article class="supplier-stat"><span>Under review</span><strong>{{ dashboard.counts.underReview }}</strong></article>
          <article class="supplier-stat"><span>Accepted products</span><strong>{{ dashboard.counts.acceptedProducts }}</strong></article>
          <article class="supplier-stat"><span>Rejected products</span><strong>{{ dashboard.counts.rejectedProducts }}</strong></article>
          <article class="supplier-stat"><span>Revision required</span><strong>{{ dashboard.counts.revisionRequired }}</strong></article>
        </div>
        @defer (on immediate) {
          <app-role-analytics-dashboard role="supplier"></app-role-analytics-dashboard>
        } @placeholder {
          <div class="supplier-empty" role="status">Loading interactive analytics…</div>
        }
        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Recently updated products</h2><a class="supplier-button secondary" routerLink="/supplier/products">View all</a></div>
          @if (dashboard.recentProducts.length) {
            <div class="supplier-table-wrap"><table class="supplier-table">
              <thead><tr><th>Product</th><th>Category</th><th>Status</th><th>Updated</th><th>Verifier remarks</th></tr></thead>
              <tbody>@for (product of dashboard.recentProducts; track product.id) {
                <tr><td><a [routerLink]="['/supplier/products', product.id]">{{ product.name }}</a></td><td>{{ product.category }}</td><td><span class="supplier-status" [attr.data-status]="product.status">{{ product.status.replace('_', ' ') }}</span></td><td>{{ product.updatedAt | date:'mediumDate' }}</td><td>{{ product.verifierRemarks || '—' }}</td></tr>
              }</tbody>
            </table></div>
          } @else {
            <div class="supplier-empty">No products yet. Add a product to begin preparing a submission.</div>
          }
        </section>
      }
    </section>
  `,
  styleUrl: './supplier-dashboard.component.scss',
})
export class SupplierDashboardComponent implements OnInit {
  private readonly supplierApi = inject(SupplierApiService);
  protected loading = true;
  protected error = '';
  protected dashboard: SupplierDashboard | null = null;

  ngOnInit(): void {
    this.supplierApi.getDashboard().subscribe({
      next: (dashboard) => { this.dashboard = dashboard; this.loading = false; },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load supplier dashboard.'); this.loading = false; },
    });
  }
}
