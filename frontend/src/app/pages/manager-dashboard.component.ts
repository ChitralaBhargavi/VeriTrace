import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ManagerDashboard } from '../models/manager.model';
import { ManagerApiService } from '../services/manager-api.service';
import { verifierErrorMessage } from './verifier-page-utils';
import { RoleAnalyticsDashboardComponent } from '../components/role-analytics-dashboard.component';

@Component({
  selector: 'app-manager-dashboard',
  imports: [DatePipe, RouterLink, RoleAnalyticsDashboardComponent],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading">
        <div><span class="verifier-eyebrow">READ-ONLY PRODUCT EXPLORATION</span><h1>Sustainability overview</h1><p>Browse published product information and independent verification outcomes.</p></div>
        <a class="verifier-button" routerLink="/manager/catalogue">Explore catalogue</a>
      </header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (loading) { <div class="verifier-empty" role="status">Loading product overview…</div> }
      @else if (dashboard) {
        <div class="verifier-grid">
          <article class="verifier-stat"><span>Total products</span><strong>{{ dashboard.counts.totalProducts }}</strong></article>
          <article class="verifier-stat"><span>Accepted products</span><strong>{{ dashboard.counts.accepted }}</strong></article>
          <article class="verifier-stat"><span>Rejected products</span><strong>{{ dashboard.counts.rejected }}</strong></article>
          <article class="verifier-stat"><span>Pending</span><strong>{{ dashboard.counts.pending }}</strong></article>
          <article class="verifier-stat"><span>Under review</span><strong>{{ dashboard.counts.underReview }}</strong></article>
          <article class="verifier-stat"><span>Revision required</span><strong>{{ dashboard.counts.revisionRequired }}</strong></article>
        </div>
        @defer (on immediate) {
          <app-role-analytics-dashboard role="manager"></app-role-analytics-dashboard>
        } @placeholder {
          <div class="verifier-empty" role="status">Loading interactive analytics…</div>
        }
        <section class="verifier-panel">
          <div class="verifier-heading"><div><h2>Recently updated products</h2></div><a class="verifier-button secondary" routerLink="/manager/catalogue">View catalogue</a></div>
          @if (dashboard.recentlyUpdated.length) {
            <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Product</th><th>Supplier</th><th>Updated</th><th>Status</th><th></th></tr></thead><tbody>
              @for (product of dashboard.recentlyUpdated; track product.id) {
                <tr><td>{{ product.name }}</td><td>{{ product.supplier }}</td><td>{{ product.updatedAt ? (product.updatedAt | date:'mediumDate') : '—' }}</td><td><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></td><td><a [routerLink]="['/manager/products', product.id]">View details</a></td></tr>
              }
            </tbody></table></div>
          } @else { <div class="verifier-empty">No submitted products are available yet.</div> }
        </section>
        <div class="verifier-banner">This workspace is read-only. Product and claim decisions remain with independent verifiers.</div>
      }
    </section>
  `,
  styleUrl: './verifier-products.component.scss',
})
export class ManagerDashboardComponent implements OnInit {
  private readonly api = inject(ManagerApiService);
  protected loading = true;
  protected error = '';
  protected dashboard: ManagerDashboard | null = null;

  ngOnInit(): void {
    this.api.getDashboard().subscribe({
      next: (dashboard) => { this.dashboard = dashboard; this.loading = false; },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'Could not load the sustainability overview.');
        this.loading = false;
      },
    });
  }
}
