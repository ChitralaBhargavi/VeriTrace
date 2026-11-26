import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VerifierApiService } from '../services/verifier-api.service';
import { VerifierDashboard } from '../models/verifier.model';
import { verifierErrorMessage } from './verifier-page-utils';
import { RoleAnalyticsDashboardComponent } from '../components/role-analytics-dashboard.component';

@Component({
  selector: 'app-verifier-dashboard',
  imports: [DatePipe, RouterLink, RoleAnalyticsDashboardComponent],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">INDEPENDENT REVIEW AUTHORITY</span><h1>Verification overview</h1><p>Review submitted supplier products and record independent, evidence-based decisions.</p></div><a class="verifier-button" routerLink="/verifier/pending">Open pending reviews</a></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (loading) { <div class="verifier-empty">Loading verification activity…</div> } @else if (dashboard) {
        <div class="verifier-grid">
          <article class="verifier-stat"><span>Total submitted products</span><strong>{{ dashboard.counts.totalSubmitted }}</strong></article>
          <article class="verifier-stat"><span>Pending reviews</span><strong>{{ dashboard.counts.pendingReviews }}</strong></article>
          <article class="verifier-stat"><span>Under review</span><strong>{{ dashboard.counts.underReview }}</strong></article>
          <article class="verifier-stat"><span>Accepted products</span><strong>{{ dashboard.counts.acceptedProducts }}</strong></article>
          <article class="verifier-stat"><span>Rejected products</span><strong>{{ dashboard.counts.rejectedProducts }}</strong></article>
          <article class="verifier-stat"><span>Revision required</span><strong>{{ dashboard.counts.revisionRequired }}</strong></article>
        </div>
        @defer (on immediate) {
          <app-role-analytics-dashboard role="verifier"></app-role-analytics-dashboard>
        } @placeholder {
          <div class="verifier-empty" role="status">Loading interactive analytics…</div>
        }
        <section class="verifier-panel">
          <div class="verifier-heading"><div><h2>Recently submitted products</h2></div><a class="verifier-button secondary" routerLink="/verifier/products">View all</a></div>
          @if (dashboard.recentProducts.length) {
            <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Product</th><th>Supplier</th><th>Submitted</th><th>Status</th><th></th></tr></thead><tbody>
              @for (product of dashboard.recentProducts; track product.id) { <tr><td>{{ product.name }}</td><td>{{ product.supplier }}</td><td>{{ product.submittedAt ? (product.submittedAt | date:'mediumDate') : '—' }}</td><td><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></td><td><a [routerLink]="['/verifier/products', product.id]">{{ product.status === 'PENDING' || product.status === 'UNDER_REVIEW' ? 'Review' : 'View' }}</a></td></tr> }
            </tbody></table></div>
          } @else { <div class="verifier-empty">No supplier submissions are available yet.</div> }
        </section>
      }
    </section>
  `,
  styleUrl: './verifier-dashboard.component.scss',
})
export class VerifierDashboardComponent implements OnInit {
  private readonly verifierApi = inject(VerifierApiService);
  protected loading = true;
  protected error = '';
  protected dashboard: VerifierDashboard | null = null;

  ngOnInit(): void {
    this.verifierApi.getDashboard().subscribe({
      next: (dashboard) => { this.dashboard = dashboard; this.loading = false; },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load verifier dashboard.'); this.loading = false; },
    });
  }
}
