import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  VerificationClaimDetails,
  VerificationClaimStatus,
  VerificationClaimSummary,
} from '../models/verification-claim.model';
import { VerificationClaimApiService } from '../services/verification-claim-api.service';

@Component({
  selector: 'app-verifier-verification-claims',
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">VERIFIER REVIEW QUEUE</span><h1>Verification Claims</h1><p>Review new supplier submissions, evidence and linked assessments. Starting a review reserves that claim to your verifier account.</p></div></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (success) { <div class="verifier-alert success" role="status">{{ success }}</div> }
      @if (loading) { <section class="verifier-panel"><div class="verifier-empty">Loading your assigned claims…</div></section> }
      @else {
        @for (group of statusGroups; track group.status) {
          <section class="verifier-panel">
            <div class="verifier-section-heading"><h2>{{ group.label }}</h2><span class="verifier-muted">{{ claimsFor(group.status).length }} claims</span></div>
            @if (claimsFor(group.status).length === 0) { <div class="verifier-empty">No claims in this section.</div> }
            @else {
              <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Product / Claim</th><th>Supplier</th><th>Submitted</th><th>Assigned</th><th>Status</th><th></th></tr></thead><tbody>
                @for (claim of claimsFor(group.status); track claim.id) {
                  <tr [class.selected-claim]="selected?.id === claim.id">
                    <td><strong>{{ claim.productName }}</strong><br><span class="verifier-muted">Claim {{ claim.id.slice(-8) }} · Cycle {{ claim.cycle }}</span></td>
                    <td>{{ claim.supplierName }}</td><td>{{ claim.submittedAt | date:'medium' }}</td><td>{{ claim.assignedAt ? (claim.assignedAt | date:'medium') : 'Not provided' }}</td>
                    <td><span class="verifier-status" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></td>
                    <td><button class="verifier-button" type="button" (click)="openClaim(claim.id)">Review claim</button></td>
                  </tr>
                }
              </tbody></table></div>
            }
          </section>
        }
      }

      @if (selected) {
        <section class="verifier-panel claim-detail">
          <div class="verifier-section-heading"><div><span class="verifier-eyebrow">CLAIM {{ selected.id }}</span><h2>{{ selected.product.name }}</h2><p>{{ selected.status.replaceAll('_', ' ') }} · Cycle {{ selected.cycle }} · Submitted {{ selected.submittedAt | date:'medium' }}</p></div>
            <span class="verifier-status" [attr.data-status]="selected.status">{{ selected.status.replaceAll('_', ' ') }}</span>
          </div>
          <h3>Supplier</h3><div class="claim-grid">
            <div><span>Organization</span><strong>{{ selected.supplier.companyName ?? selected.supplier.name }}</strong></div>
            <div><span>Contact</span><strong>{{ selected.supplier.name }} · {{ selected.supplier.email }}</strong></div>
            <div><span>Registration number</span><strong>{{ selected.supplier.registrationNumber ?? '—' }}</strong></div>
            <div><span>Address</span><strong>{{ selected.supplier.address ?? '—' }}</strong></div>
          </div>
          <h3>Product information</h3><div class="claim-grid">
            <div><span>Category</span><strong>{{ selected.product.category }}</strong></div>
            <div><span>Brand / SKU</span><strong>{{ selected.product.brandName ?? '—' }} / {{ selected.product.productCode ?? '—' }}</strong></div>
            <div><span>Manufacturing location</span><strong>{{ selected.product.manufacturingLocation ?? '—' }}</strong></div>
            <div><span>Materials</span><strong>{{ selected.product.materials.join(', ') || '—' }}</strong></div>
            <div class="wide"><span>Description</span><strong>{{ selected.product.description }}</strong></div>
            <div class="wide"><span>Production details</span><strong>{{ selected.product.productionDetails ?? '—' }}</strong></div>
          </div>

          <h3>Carbon assessment</h3>
          @if (selected.carbonAssessment; as carbon) {
            <div class="claim-grid">
              <div><span>Production batch</span><strong>{{ carbon.productionBatchId || 'Not provided' }}</strong></div>
              <div><span>Manufacturing location</span><strong>{{ carbon.manufacturingLocation || 'Not provided' }}</strong></div>
              <div><span>Reporting period</span><strong>{{ carbon.reportingPeriodStart ? (carbon.reportingPeriodStart | date:'mediumDate') : 'Not provided' }} – {{ carbon.reportingPeriodEnd ? (carbon.reportingPeriodEnd | date:'mediumDate') : 'Not provided' }}</strong></div>
              <div><span>Production</span><strong>{{ carbon.productionQuantity ?? 'Not provided' }} {{ carbon.productionUnit || '' }} · Batch size {{ carbon.batchSize ?? 'Not provided' }}</strong></div>
              <div><span>Electricity consumed</span><strong>{{ carbon.electricity.quantityKwh ?? 'Not provided' }} kWh · Source {{ carbon.electricity.source ?? 'Not provided' }} · Renewable share {{ carbon.electricity.renewablePercentage ?? 'Not provided' }}%</strong></div>
              <div><span>Waste</span><strong>{{ carbon.waste.generatedQuantity ?? 'Not provided' }} {{ carbon.waste.unit || '' }} · Recycled {{ carbon.waste.recycledQuantity ?? 'Not provided' }} · Landfilled {{ carbon.waste.landfilledQuantity ?? 'Not provided' }} · Incinerated {{ carbon.waste.incineratedQuantity ?? 'Not provided' }} · Other {{ carbon.waste.otherDisposalQuantity ?? 'Not provided' }} ({{ carbon.waste.otherDisposalMethod || 'Not provided' }})</strong></div>
              <div><span>Water and wastewater</span><strong>{{ carbon.water.quantity ?? 'Not provided' }} {{ carbon.water.unit || '' }} · Source {{ carbon.water.source || 'Not provided' }} · Treatment {{ carbon.water.wastewaterTreatment || 'Not provided' }} · Wastewater {{ carbon.water.wastewaterQuantity ?? 'Not provided' }}</strong></div>
            </div>
            @for (fuel of carbon.fuels; track $index) { <p class="verifier-muted">Fuel: {{ fuel.key || 'Not provided' }} · {{ fuel.quantity ?? 'Not provided' }} {{ fuel.unit || '' }}</p> }
            @for (material of carbon.materials; track $index) { <p class="verifier-muted">Material: {{ material.key || 'Not provided' }} · Category {{ material.category || 'Not provided' }} · {{ material.quantity ?? 'Not provided' }} {{ material.unit || '' }} · {{ material.recycledPercentage ?? 'Not provided' }}% recycled · Supplier {{ material.supplier || 'Not provided' }}</p> }
            @for (transport of carbon.transportation; track $index) { <p class="verifier-muted">Transport: {{ transport.origin || 'Not provided' }} → {{ transport.destination || 'Not provided' }} · {{ transport.mode || 'Not provided' }} · {{ transport.distanceKm ?? 'Not provided' }} km · Cargo {{ transport.cargoTonnes ?? 'Not provided' }} · {{ transport.trips ?? 'Not provided' }} trips</p> }
          } @else { <p class="verifier-muted">No linked carbon assessment was returned.</p> }

          <h3>Sustainability claims</h3>
          @if (selected.claims.length) {
            @for (claim of selected.claims; track claim.id) {
              <article class="claim-evidence-card"><strong>{{ claim.title }} · {{ claim.category }}</strong><p>{{ claim.description }}</p><p>{{ claim.supportingExplanation }}</p></article>
            }
          } @else { <p class="verifier-muted">No sustainability claims were returned.</p> }

          <h3>Supporting evidence</h3>
          @if (selected.evidence.length) {
            <div class="evidence-list">@for (file of selected.evidence; track file.id) {
              <div><span>{{ file.fileName }} · {{ file.category }} · {{ (file.size / 1024).toFixed(0) }} KB</span><button class="verifier-button secondary" type="button" (click)="downloadEvidence(file.id)">Download</button></div>
            }</div>
          } @else { <p class="verifier-muted">No evidence files are linked to this claim.</p> }

          @if (selected.review) {
            <h3>Recorded decision</h3><p><strong>{{ selected.status }}</strong> · {{ selected.review.decidedAt | date:'medium' }}</p><p><strong>Comments:</strong> {{ selected.review.comments }}</p>
            @if (selected.review.rejectionReason) { <p><strong>Rejection reason:</strong> {{ selected.review.rejectionReason }}</p> }
          }
          <h3>Assignment and review history</h3>
          <p>Assigned {{ selected.assignedAt ? (selected.assignedAt | date:'medium') : 'Not provided' }}</p>
          @for (entry of selected.history; track $index) { <p class="verifier-muted">{{ entry.action }} · {{ entry.actorName }} · {{ entry.at | date:'medium' }}{{ entry.reason ? ' · ' + entry.reason : '' }}{{ entry.comments ? ' · ' + entry.comments : '' }}</p> }
          @if (selected.status === 'PENDING_ASSIGNMENT' || selected.status === 'ASSIGNED') {
            <button class="verifier-button" type="button" (click)="startReview()" [disabled]="saving">Start review</button>
          }
          @if (selected.status === 'IN_REVIEW') {
            <form class="review-form" (ngSubmit)="decide()">
              <label for="reviewComments">Review comments <span>(required)</span></label>
              <textarea id="reviewComments" name="comments" [(ngModel)]="comments" rows="4" maxlength="4000" required></textarea>
              @if (decision === 'REJECTED') {
                <label for="rejectionReason">Rejection reason <span>(required)</span></label>
                <textarea id="rejectionReason" name="reason" [(ngModel)]="rejectionReason" rows="3" maxlength="2000" required></textarea>
              }
              <div class="verifier-actions">
                <button class="verifier-button" type="button" (click)="chooseDecision('VERIFIED')" [disabled]="saving">Verify claim</button>
                <button class="verifier-button reject" type="button" (click)="chooseDecision('REJECTED')" [disabled]="saving">Reject claim</button>
                @if (decision) { <button class="verifier-button secondary" type="button" (click)="cancelDecision()" [disabled]="saving">Cancel decision</button> }
              </div>
              @if (decision) {
                <p class="decision-prompt">Confirm {{ decision === 'VERIFIED' ? 'verification' : 'rejection' }}. This decision will be recorded in claim history and notified to the supplier.</p>
                <button class="verifier-button confirm" type="submit" [disabled]="saving || !comments.trim() || (decision === 'REJECTED' && !rejectionReason.trim())">{{ saving ? 'Saving…' : 'Confirm decision' }}</button>
              }
            </form>
          }
          <a class="verifier-button secondary back-link" routerLink="/verifier/claims">Back to assigned claims</a>
        </section>
      }
    </section>
  `,
  styles: [`
    .selected-claim { background:#f3f8f2; }
    .verifier-toolbar { display:flex; align-items:center; gap:9px; margin-bottom:12px; color:#627568; font-size:11px; }
    .verifier-toolbar select { padding:8px; border:1px solid #e4ebe4; border-radius:6px; background:#fff; }
    .claim-detail h3 { margin:20px 0 10px; color:#355444; font-size:12px; }
    .claim-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:10px; }
    .claim-grid > div { display:grid; gap:5px; padding:10px; border-radius:6px; background:#f7faf6; }
    .claim-grid span,.verifier-muted { color:#829087; font-size:9px; }
    .claim-grid strong { color:#395646; font-size:10px; overflow-wrap:anywhere; }
    .claim-grid .wide { grid-column:1/-1; }
    .claim-evidence-card { margin:8px 0; padding:10px; border-radius:7px; background:#f7faf6; color:#526b5b; font-size:10px; }
    .claim-evidence-card p { margin:6px 0 0; line-height:1.55; }
    .evidence-list > div { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-bottom:1px solid #edf1ed; color:#526b5b; font-size:9px; }
    .review-form { display:grid; gap:9px; margin-top:20px; }
    .review-form label { color:#516b59; font-size:10px; font-weight:600; }
    .review-form label span { color:#b25042; }
    .review-form textarea { width:100%; box-sizing:border-box; padding:10px; border:1px solid #dfe8df; border-radius:6px; color:#405b4b; font:inherit; }
    .verifier-actions { display:flex; flex-wrap:wrap; gap:8px; }
    .decision-prompt { color:#916b39; font-size:10px; }
    .back-link { display:inline-block; margin-top:16px; }
    @media(max-width:600px) { .claim-grid .wide { grid-column:auto; } }
  `],
  styleUrl: './verifier-workspace.scss',
})
export class VerifierVerificationClaimsComponent implements OnInit {
  private readonly api = inject(VerificationClaimApiService);
  private readonly route = inject(ActivatedRoute);
  protected claims: VerificationClaimSummary[] = [];
  protected selected: VerificationClaimDetails | null = null;
  protected loading = true;
  protected saving = false;
  protected error = '';
  protected success = '';
  protected comments = '';
  protected rejectionReason = '';
  protected decision: 'VERIFIED' | 'REJECTED' | null = null;
  protected readonly statusGroups: Array<{ status: VerificationClaimStatus; label: string }> = [
    { status: 'PENDING_ASSIGNMENT', label: 'New Requests' },
    { status: 'ASSIGNED', label: 'Pending Review' },
    { status: 'IN_REVIEW', label: 'In Review' },
    { status: 'VERIFIED', label: 'Verified' },
    { status: 'REJECTED', label: 'Rejected' },
  ];

  ngOnInit(): void {
    this.load(this.route.snapshot.queryParamMap.get('claimId') ?? undefined);
  }

  protected claimsFor(status: VerificationClaimStatus): VerificationClaimSummary[] {
    return this.claims.filter((claim) => claim.status === status);
  }

  protected openClaim(claimId: string): void {
    this.error = '';
    this.success = '';
    this.api.getAssignedClaim(claimId).subscribe({
      next: (claim) => { this.selected = claim; this.comments = ''; this.rejectionReason = ''; this.decision = null; },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not load this assigned claim.'); },
    });
  }

  protected startReview(): void {
    if (!this.selected || this.selected.status !== 'ASSIGNED') return;
    this.saving = true;
    this.error = '';
    this.api.startReview(this.selected.id).subscribe({
      next: ({ message, claim }) => { this.selected = claim; this.success = message; this.saving = false; this.load(claim.id); },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not start the claim review.'); this.saving = false; },
    });
  }

  protected chooseDecision(decision: 'VERIFIED' | 'REJECTED'): void {
    this.decision = decision;
    this.error = '';
    if (decision === 'VERIFIED') this.rejectionReason = '';
  }

  protected cancelDecision(): void {
    this.decision = null;
    this.rejectionReason = '';
  }

  protected decide(): void {
    if (!this.selected || !this.decision || !this.comments.trim() ||
      (this.decision === 'REJECTED' && !this.rejectionReason.trim())) {
      this.error = 'Enter review comments and, for a rejection, a rejection reason.';
      return;
    }
    if (!window.confirm(`Confirm ${this.decision === 'VERIFIED' ? 'verification' : 'rejection'} of this claim?`)) return;
    this.saving = true;
    this.error = '';
    this.api.decide(this.selected.id, this.decision, this.comments.trim(), this.rejectionReason.trim() || undefined).subscribe({
      next: ({ message, claim }) => {
        this.selected = claim;
        this.success = message;
        this.saving = false;
        this.decision = null;
        this.load(claim.id);
      },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not record this decision.'); this.saving = false; },
    });
  }

  protected downloadEvidence(documentId: string): void {
    if (!this.selected) return;
    this.api.downloadAssignedEvidence(this.selected.id, documentId).subscribe({
      next: (blob) => {
        const fileName = this.selected?.evidence.find((item) => item.id === documentId)?.fileName ?? 'evidence';
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not download claim evidence.'); },
    });
  }

  private load(selectId?: string): void {
    this.loading = true;
    this.api.getAssignedClaims().subscribe({
      next: (claims) => {
        this.claims = claims;
        this.loading = false;
        if (selectId) this.openClaim(selectId);
        else if (this.selected && !claims.some((claim) => claim.id === this.selected?.id)) this.selected = null;
      },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not load assigned claims.'); this.loading = false; },
    });
  }

  private getError(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse ? error.error?.error?.message ?? fallback : fallback;
  }
}
