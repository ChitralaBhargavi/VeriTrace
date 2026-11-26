import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AdminService } from '../services/admin.service';
import {
  VerificationClaimDetails,
  VerificationClaimStatus,
  VerificationClaimSummary,
} from '../models/verification-claim.model';

@Component({
  selector: 'app-admin-verification-requests',
  imports: [DatePipe],
  template: `
    <section class="admin-page">
      <header class="page-heading"><div><span class="eyebrow">INDEPENDENT REVIEW</span><h1>Verification Activity</h1><p>Review submitted product records and verifier decisions.</p></div></header>
      @if (error) { <div class="feedback feedback-error" role="alert">{{ error }}</div> }
      <section class="panel">
        <div class="filters"><label>Status
          <select (change)="changeStatus($event)">
            <option value="">All statuses</option>
            <option value="PENDING_ASSIGNMENT">Unassigned</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_REVIEW">In review</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </label></div>
        @if (loading) { <div class="state-card">Loading verification requests…</div> }
        @else if (claims.length === 0) { <div class="state-card">No verification requests match this filter.</div> }
        @else {
          <div class="table-wrap"><table><thead><tr><th>Claim</th><th>Product</th><th>Supplier</th><th>Submitted</th><th>Status</th><th>Assigned verifier</th></tr></thead><tbody>
            @for (claim of claims; track claim.id) {
              <tr [class.selected-row]="selected?.id === claim.id">
                <td><button class="text-button" type="button" (click)="selectClaim(claim.id)">{{ claim.id.slice(-8) }} · Cycle {{ claim.cycle }}</button></td>
                <td>{{ claim.productName }}</td><td>{{ claim.supplierName }}</td><td>{{ claim.submittedAt | date:'medium' }}</td>
                <td><span class="status-chip" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></td>
                <td>{{ claim.assignedVerifier?.name ?? (claim.status === 'PENDING_ASSIGNMENT' ? 'Awaiting verifier review' : 'Not provided') }}@if (claim.assignedAt) { <small>{{ claim.assignedAt | date:'medium' }}</small> }</td>
              </tr>
            }
          </tbody></table></div>
        }
      </section>

      @if (selected) {
        <section class="panel claim-detail">
          <header class="page-heading"><div><span class="eyebrow">CLAIM {{ selected.id }}</span><h1>{{ selected.product.name }}</h1><p>{{ selected.status.replaceAll('_', ' ') }} · Cycle {{ selected.cycle }}</p></div></header>
          <h3>Supplier</h3><div class="admin-detail-grid">
            <div><span>Organization</span><strong>{{ selected.supplier.companyName ?? selected.supplier.name }}</strong></div>
            <div><span>Contact</span><strong>{{ selected.supplier.name }} · {{ selected.supplier.email }}</strong></div>
            <div><span>Registration number</span><strong>{{ selected.supplier.registrationNumber ?? '—' }}</strong></div>
            <div><span>Address</span><strong>{{ selected.supplier.address ?? '—' }}</strong></div>
            <div><span>Business type</span><strong>{{ selected.supplier.businessCategory ?? '—' }}</strong></div>
          </div>
          <h3>Product information</h3><div class="admin-detail-grid">
            <div><span>Category</span><strong>{{ selected.product.category }}</strong></div>
            <div><span>Brand / SKU</span><strong>{{ selected.product.brandName ?? '—' }} / {{ selected.product.productCode ?? '—' }}</strong></div>
            <div><span>Manufacturing location</span><strong>{{ selected.product.manufacturingLocation ?? '—' }}</strong></div>
            <div><span>Materials</span><strong>{{ selected.product.materials.join(', ') || '—' }}</strong></div>
            <div class="wide"><span>Description</span><strong>{{ selected.product.description }}</strong></div>
            <div class="wide"><span>Production details</span><strong>{{ selected.product.productionDetails ?? '—' }}</strong></div>
          </div>
          <h3>Carbon Assessment</h3>
          @if (selected.carbonAssessment; as carbon) {
            <div class="admin-detail-grid">
              <div><span>Batch</span><strong>{{ carbon.productionBatchId }}</strong></div>
              <div><span>Reporting period</span><strong>{{ carbon.reportingPeriodStart | date:'mediumDate' }} – {{ carbon.reportingPeriodEnd | date:'mediumDate' }}</strong></div>
              <div><span>Production</span><strong>{{ carbon.productionQuantity }} {{ carbon.productionUnit }} · Batch size {{ carbon.batchSize }}</strong></div>
              <div><span>Manufacturing</span><strong>{{ carbon.manufacturingLocation }}</strong></div>
              <div><span>Electricity</span><strong>{{ carbon.electricity.quantityKwh }} kWh · {{ carbon.electricity.source }} · {{ carbon.electricity.renewablePercentage }}% renewable</strong></div>
              <div><span>Fuel entries</span><strong>{{ carbon.fuels.length }}</strong></div>
              <div><span>Material entries</span><strong>{{ carbon.materials.length }}</strong></div>
              <div><span>Transport entries</span><strong>{{ carbon.transportation.length }}</strong></div>
              <div><span>Waste</span><strong>{{ carbon.waste.generatedQuantity }} {{ carbon.waste.unit }}</strong></div>
              <div><span>Water</span><strong>{{ carbon.water.quantity }} {{ carbon.water.unit }} · {{ carbon.water.source ?? 'Source unavailable' }}</strong></div>
            </div>
            @for (fuel of carbon.fuels; track $index) { <p class="admin-muted">Fuel: {{ fuel.key }} · {{ fuel.quantity }} {{ fuel.unit }}</p> }
            @for (material of carbon.materials; track $index) { <p class="admin-muted">Material: {{ material.key }} · {{ material.quantity }} {{ material.unit }} · {{ material.recycledPercentage }}% recycled · {{ material.supplier }}</p> }
            @for (transport of carbon.transportation; track $index) { <p class="admin-muted">Transport: {{ transport.origin }} → {{ transport.destination }} · {{ transport.mode }} · {{ transport.distanceKm }} km · {{ transport.trips }} trips</p> }
          } @else { <p class="admin-muted">Linked assessment is unavailable.</p> }

          <h3>Sustainability claims and evidence</h3>
          @for (claim of selected.claims; track claim.id) { <article class="admin-claim"><strong>{{ claim.title }} · {{ claim.category }}</strong><p>{{ claim.description }}</p><p>{{ claim.supportingExplanation }}</p></article> }
          @if (selected.evidence.length) {
            <div class="admin-evidence-list">@for (file of selected.evidence; track file.id) {
              <div><span>{{ file.fileName }} · {{ file.category }} · {{ (file.size / 1024).toFixed(0) }} KB</span><button class="small-action" type="button" (click)="downloadEvidence(file.id)">Download</button></div>
            }</div>
          } @else { <p class="admin-muted">No evidence files are linked.</p> }

          @if (selected.review) { <h3>Final review</h3><p><strong>{{ selected.status }}</strong> · {{ selected.review.decidedAt | date:'medium' }}</p><p>{{ selected.review.comments }}</p>@if (selected.review.rejectionReason) { <p>Reason: {{ selected.review.rejectionReason }}</p> } }
          <h3>Assignment and review history</h3>
          @for (entry of selected.history; track $index) { <p class="admin-muted">{{ entry.action }} · {{ entry.actorName }} · {{ entry.at | date:'medium' }}{{ entry.reason ? ' · ' + entry.reason : '' }}{{ entry.comments ? ' · ' + entry.comments : '' }}</p> }
        </section>
      }
    </section>
  `,
  styles: [`
    .claim-detail h3 { margin: 20px 0 10px; color: #355444; font-size: 12px; }
    .admin-detail-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 12px; }
    .admin-detail-grid > div { display: grid; gap: 5px; padding: 10px; border-radius: 6px; background: #f7faf6; }
    .admin-detail-grid span, .admin-muted { color: #829087; font-size: 9px; }
    .admin-detail-grid strong { color: #395646; font-size: 10px; overflow-wrap: anywhere; }
    .admin-detail-grid .wide { grid-column: 1 / -1; }
    td small { display:block; color:#829087; font-size:9px; }
    .admin-evidence-list > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; align-items: center; padding: 8px 0; border-bottom: 1px solid #edf1ed; color: #526b5b; font-size: 9px; }
    .admin-claim { margin: 8px 0; padding: 10px; border-radius: 7px; background: #f7faf6; color: #526b5b; font-size: 9px; }
    .selected-row { background: #f3f8f2; }
    .filters select { height: 34px; margin-left: 8px; padding: 0 8px; border: 1px solid #e5ebe5; border-radius: 7px; color: #607367; background: #fff; }
    @media(max-width: 600px) { .admin-detail-grid .wide { grid-column: auto; } }
  `],
  styleUrl: './admin-pages.component.scss',
})
export class AdminVerificationRequestsComponent implements OnInit {
  private readonly admin = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  protected claims: VerificationClaimSummary[] = [];
  protected selected: VerificationClaimDetails | null = null;
  protected loading = true;
  protected error = '';
  private status: VerificationClaimStatus | undefined;

  ngOnInit(): void {
    this.loadClaims(this.route.snapshot.queryParamMap.get('claimId') ?? undefined);
  }

  protected changeStatus(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.status = value ? value as VerificationClaimStatus : undefined;
    this.loadClaims();
  }

  protected selectClaim(claimId: string): void {
    this.error = '';
    this.admin.getVerificationClaim(claimId).subscribe({
      next: (claim) => { this.selected = claim; },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not load claim details.'); },
    });
  }

  protected downloadEvidence(documentId: string): void {
    if (!this.selected) return;
    this.admin.downloadClaimEvidence(this.selected.id, documentId).subscribe({
      next: (blob) => this.saveFile(blob, this.selected?.evidence.find((item) => item.id === documentId)?.fileName ?? 'evidence'),
      error: (error: unknown) => { this.error = this.getError(error, 'Could not download claim evidence.'); },
    });
  }

  private loadClaims(selectId?: string): void {
    this.loading = true;
    this.admin.getVerificationClaims(this.status).subscribe({
      next: (claims) => {
        this.claims = claims;
        this.loading = false;
        if (selectId) this.selectClaim(selectId);
        else if (this.selected && !claims.some((claim) => claim.id === this.selected?.id)) this.selected = null;
      },
      error: (error: unknown) => { this.error = this.getError(error, 'Could not load verification requests.'); this.loading = false; },
    });
  }

  private saveFile(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private getError(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse ? error.error?.error?.message ?? fallback : fallback;
  }
}
