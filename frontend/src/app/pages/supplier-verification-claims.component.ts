import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SupplierApiService } from '../services/supplier-api.service';
import { VerificationClaimApiService } from '../services/verification-claim-api.service';
import { VerificationClaimSummary } from '../models/verification-claim.model';

@Component({
  selector: 'app-supplier-verification-claims',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">PRODUCT REVIEW</span><h1>My Verification Claims</h1><p>Track verifier review progress, decisions and feedback for your submitted products.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (success) { <div class="supplier-alert success" role="status">{{ success }}</div> }
      <section class="supplier-panel">
        @if (loading) { <div class="supplier-empty">Loading verification claims…</div> }
        @else if (claims.length === 0) { <div class="supplier-empty">No verification claims yet. Open an eligible product and choose Submit for Verification.</div> }
        @else {
          <div class="supplier-table-wrap"><table class="supplier-table"><thead><tr><th>Product / Claim</th><th>Submitted</th><th>Status</th><th>Assigned verifier</th><th>Result / feedback</th><th></th></tr></thead><tbody>
            @for (claim of claims; track claim.id) {
              <tr [class.selected-claim]="selected?.id === claim.id">
                <td><strong>{{ claim.productName }}</strong><br><span class="supplier-muted">Claim {{ claim.id.slice(-8) }} · Cycle {{ claim.cycle }}</span></td>
                <td>{{ claim.submittedAt | date:'medium' }}</td>
                <td><span class="supplier-status" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></td>
                <td>{{ claim.assignedVerifier?.name ? 'In review with ' + claim.assignedVerifier?.name : claim.status === 'PENDING_ASSIGNMENT' ? 'Available to approved verifiers' : 'Not provided' }}</td>
                <td>{{ claim.review?.rejectionReason ?? claim.review?.comments ?? 'No review result yet.' }}</td>
                <td class="claim-actions"><button class="supplier-button secondary" type="button" (click)="select(claim)">Details</button>
                  @if (claim.status === 'REJECTED') { <button class="supplier-button" type="button" (click)="resubmit(claim)" [disabled]="resubmitting">{{ resubmitting ? 'Submitting…' : 'Resubmit' }}</button> }
                  <a class="supplier-button secondary" [routerLink]="['/supplier/products', claim.productId]">Open product</a>
                </td>
              </tr>
            }
          </tbody></table></div>
        }
      </section>
      @if (selected) {
        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>{{ selected.productName }} · Claim {{ selected.id }}</h2><span class="supplier-status" [attr.data-status]="selected.status">{{ selected.status.replaceAll('_', ' ') }}</span></div>
          <p>Submitted {{ selected.submittedAt | date:'medium' }} · Cycle {{ selected.cycle }}</p>
          <p><strong>Reviewing verifier:</strong> {{ selected.assignedVerifier?.name ?? (selected.status === 'PENDING_ASSIGNMENT' ? 'Not started' : 'Not provided') }}</p>
          @if (selected.review) { <h3>Review outcome</h3><p><strong>{{ selected.status }}</strong> · {{ selected.review.decidedAt | date:'medium' }}</p><p><strong>Comments:</strong> {{ selected.review.comments }}</p>@if (selected.review.rejectionReason) { <p><strong>Rejection reason:</strong> {{ selected.review.rejectionReason }}</p> } }
        </section>
      }
    </section>
  `,
  styles: [`.selected-claim { background:#f4f8f2; }.claim-actions { min-width:190px; display:flex; flex-wrap:wrap; gap:5px; }`],
  styleUrl: './supplier-claims.component.scss',
})
export class SupplierVerificationClaimsComponent implements OnInit {
  private readonly api = inject(VerificationClaimApiService);
  private readonly supplier = inject(SupplierApiService);
  private readonly route = inject(ActivatedRoute);
  protected claims: VerificationClaimSummary[] = [];
  protected selected: VerificationClaimSummary | null = null;
  protected loading = true;
  protected resubmitting = false;
  protected error = '';
  protected success = '';

  ngOnInit(): void {
    this.load(this.route.snapshot.queryParamMap.get('claimId') ?? undefined);
  }

  protected select(claim: VerificationClaimSummary): void {
    this.selected = claim;
  }

  protected resubmit(claim: VerificationClaimSummary): void {
    if (!window.confirm(`Resubmit ${claim.productName} to the verifier review queue?`)) return;
    this.resubmitting = true;
    this.error = '';
    this.success = '';
    this.supplier.resubmitVerificationClaim(claim.id).subscribe({
      next: (result) => { this.success = result.message; this.resubmitting = false; this.load(claim.id); },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not resubmit the verification claim.'); this.resubmitting = false; },
    });
  }

  private load(selectId?: string): void {
    this.api.getSupplierClaims().subscribe({
      next: (claims) => {
        this.claims = claims;
        this.loading = false;
        if (selectId) this.selected = claims.find((claim) => claim.id === selectId) ?? null;
      },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not load verification claims.'); this.loading = false; },
    });
  }

  private getError(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse ? error.error?.error?.message ?? fallback : fallback;
  }
}
