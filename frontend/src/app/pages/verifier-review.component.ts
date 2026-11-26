import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CarbonAssessment, CarbonReviewStatus } from '../models/carbon.model';
import {
  ClaimVerificationDecision,
  ProductVerificationDecision,
  VerifierDocument,
  VerifierProductDetails,
} from '../models/verifier.model';
import { VerifierApiService } from '../services/verifier-api.service';
import { CarbonApiService } from '../services/carbon-api.service';
import { verifierErrorMessage, saveBlob } from './verifier-page-utils';

@Component({
  selector: 'app-verifier-review',
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading">
        <div><span class="verifier-eyebrow">INDEPENDENT PRODUCT REVIEW</span><h1>{{ product?.name || 'Product review' }}</h1><p>Inspect supplier details and evidence, decide each claim, then record the overall product outcome.</p></div>
        <a class="verifier-button secondary" routerLink="/verifier/products">← Submitted products</a>
      </header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (success) { <div class="verifier-alert success" role="status">{{ success }}</div> }
      @if (loading) { <div class="verifier-empty">Loading product record and starting review…</div> }
      @else if (product) {
        @if (product.status === 'UNDER_REVIEW') {
          <div class="verifier-banner">Review in progress. Decisions are recorded with your verifier account and cannot be changed unless the supplier completes a revision and resubmits.</div>
        } @else {
          <div class="verifier-banner">This product is {{ product.status.replaceAll('_', ' ').toLowerCase() }}. You can inspect its record and history, but no new decisions can be made.</div>
        }

        <section class="verifier-panel">
          <div class="verifier-heading"><div><h2>Product and supplier information</h2></div><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></div>
          <div class="verifier-info-grid">
            <div class="verifier-info"><span>Category</span><strong>{{ product.category }}</strong></div>
            <div class="verifier-info"><span>Brand</span><strong>{{ product.brandName || '—' }}</strong></div>
            <div class="verifier-info"><span>Supplier</span><strong>{{ product.supplier.companyName || product.supplier.name }}</strong></div>
            <div class="verifier-info"><span>Supplier contact</span><strong>{{ product.supplier.name }} · {{ product.supplier.email }}</strong></div>
            <div class="verifier-info"><span>Business category</span><strong>{{ product.supplier.businessCategory || '—' }}</strong></div>
            <div class="verifier-info"><span>Registration number</span><strong>{{ product.supplier.registrationNumber || '—' }}</strong></div>
            <div class="verifier-info"><span>Address</span><strong>{{ product.supplier.address || '—' }}</strong></div>
            <div class="verifier-info"><span>Phone and website</span><strong>{{ product.supplier.contactPhone || '—' }} · {{ product.supplier.website || '—' }}</strong></div>
            <div class="verifier-info verifier-full"><span>Product description</span><strong>{{ product.description }}</strong></div>
            <div class="verifier-info"><span>Specifications</span><strong>{{ product.specifications || '—' }}</strong></div>
            <div class="verifier-info"><span>Raw materials</span><strong>{{ product.materials.join(', ') || '—' }}</strong></div>
            <div class="verifier-info"><span>Manufacturing location</span><strong>{{ product.manufacturingLocation || '—' }}</strong></div>
            <div class="verifier-info"><span>Manufacturing process</span><strong>{{ product.manufacturingProcess || '—' }}</strong></div>
            <div class="verifier-info verifier-full"><span>Production details</span><strong>{{ product.productionDetails || '—' }}</strong></div>
            <div class="verifier-info"><span>Submitted</span><strong>{{ product.submittedAt ? (product.submittedAt | date:'medium') : '—' }}</strong></div>
          </div>
          @if (product.imageDocumentId) {
            <div class="verifier-evidence"><button type="button" (click)="openDocument(product.imageDocumentId!, 'Product image')">Open product image</button></div>
          }
          @if (imagePreview) { <img class="verifier-image-preview" [src]="imagePreview" alt="Supplier product image"> }
          @if (product.status === 'ACCEPTED') {
            <div class="verifier-claim-history"><strong>Public QR status: {{ product.qr?.status ?? 'Unavailable' }}</strong>@if (product.qr?.status === 'ACTIVE') { <p>{{ product.qr?.publicUrl }}</p><div class="verifier-actions"><button class="verifier-button secondary" type="button" (click)="copyQrLink()">Copy public link</button><button class="verifier-button secondary" type="button" (click)="downloadQr()">Download QR PNG</button></div> }</div>
            @if (qrImageUrl) { <img class="verifier-image-preview" [src]="qrImageUrl" alt="VeriTrace public product QR code"> }
          }
          @if (product.priorDecisions.length) {
            <div class="verifier-claim-history"><strong>Earlier product decisions</strong>
              @for (record of product.priorDecisions; track record.id) { <div>{{ record.decision.replaceAll('_', ' ') }} · {{ record.decidedAt | date:'medium' }}{{ record.remarks ? ' — ' + record.remarks : '' }}</div> }
            </div>
          }
        </section>

        <section class="verifier-panel">
          <h2>Sustainability claims ({{ product.claims.length }})</h2>
          @for (claim of product.claims; track claim.id) {
            <article class="verifier-claim">
              <div class="verifier-heading"><div><h3>{{ claim.title }}</h3><div class="verifier-claim-meta"><span>{{ claim.category }}</span><span>Evidence {{ claim.requiresEvidence ? 'required' : 'optional' }}</span><span>{{ claim.evidence.length }} file(s)</span></div></div><span class="verifier-status" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></div>
              <p><strong>Claim:</strong> {{ claim.description }}</p><p><strong>Supplier explanation:</strong> {{ claim.supportingExplanation }}</p>
              @if (claim.evidence.length) {
                <div class="verifier-evidence">@for (evidence of claim.evidence; track evidence.id) { <button type="button" (click)="openDocument(evidence.id, evidence.fileName)">Open {{ evidence.fileName }} · {{ (evidence.size / 1024).toFixed(0) }} KB</button> }</div>
              } @else { <p class="verifier-muted">No linked evidence was provided for this claim.</p> }
              @for (entry of claim.decisionHistory; track $index) {
                <div class="verifier-claim-history">{{ entry.decision.replaceAll('_', ' ') }} · {{ entry.decidedAt | date:'medium' }}{{ entry.remarks ? ' — ' + entry.remarks : '' }}</div>
              }
              @if (canDecide && claim.status === 'PENDING') {
                <div class="verifier-form" style="margin-top:12px">
                  <div class="verifier-field verifier-full"><label [for]="'claim-remarks-' + claim.id">Verifier remarks (required for rejection or revision)</label><textarea [id]="'claim-remarks-' + claim.id" [value]="claimRemarks[claim.id] || ''" (input)="setClaimRemarks(claim.id, $event)" maxlength="2000"></textarea></div>
                  <div class="verifier-actions verifier-full">
                    <button class="verifier-button" type="button" (click)="decideClaim(claim.id, 'ACCEPTED')">Accept claim</button>
                    <button class="verifier-button reject" type="button" (click)="decideClaim(claim.id, 'REJECTED')">Reject claim</button>
                    <button class="verifier-button revision" type="button" (click)="decideClaim(claim.id, 'NEEDS_REVISION')">Request claim revision</button>
                  </div>
                </div>
              }
            </article>
          } @empty { <div class="verifier-empty">This product has no sustainability claims to review.</div> }
        </section>

        <section class="verifier-panel">
          <div class="verifier-heading"><div><h2>Product assessment details</h2><p class="verifier-muted">Review the supplier-entered activity information and evidence.</p></div>
            @if (carbonAssessment) { <span class="verifier-status" [attr.data-status]="carbonAssessment.review.status">{{ carbonAssessment.review.status.replaceAll('_', ' ') }}</span> }
          </div>
          @if (carbonLoading) { <div class="verifier-empty" role="status">Loading carbon assessment…</div> }
          @else if (!carbonAssessment) { <div class="verifier-empty">No carbon assessment has been submitted for this product.</div> }
          @else {
            <p><strong>Batch / reporting period:</strong> {{ carbonAssessment.productionBatchId }} · {{ carbonAssessment.reportingPeriodStart | date:'mediumDate' }} – {{ carbonAssessment.reportingPeriodEnd | date:'mediumDate' }}</p>
            <p><strong>Production:</strong> {{ carbonAssessment.productionQuantity }} {{ carbonAssessment.productionUnit }} · <strong>Manufacturing location:</strong> {{ carbonAssessment.manufacturingLocation }}</p>
            <p><strong>Batch size:</strong> {{ carbonAssessment.batchSize ?? '—' }}</p>
            <h3>Electricity</h3><p>{{ carbonAssessment.electricity.quantityKwh }} kWh · {{ carbonAssessment.electricity.source }} · {{ carbonAssessment.electricity.renewablePercentage }}% renewable</p>
            <h3>Fuel</h3>@for (fuel of carbonAssessment.fuels; track $index) { <p>{{ fuel.key }} · {{ fuel.quantity }} {{ fuel.unit }}</p> } @if (!carbonAssessment.fuels.length) { <p class="verifier-muted">No fuel entries.</p> }
            <h3>Raw materials</h3>@for (material of carbonAssessment.materials; track $index) { <p>{{ material.key }} · {{ material.category }} · {{ material.quantity }} {{ material.unit }} · {{ material.recycledPercentage }}% recycled · Supplier {{ material.supplier || '—' }}</p> } @if (!carbonAssessment.materials.length) { <p class="verifier-muted">No raw material entries.</p> }
            <h3>Transportation</h3>@for (transport of carbonAssessment.transportation; track $index) { <p>{{ transport.origin || 'Origin not specified' }} → {{ transport.destination || 'Destination not specified' }} · {{ transport.mode }} · {{ transport.distanceKm }} km · {{ transport.cargoTonnes }} tonnes · {{ transport.trips }} trips</p> } @if (!carbonAssessment.transportation.length) { <p class="verifier-muted">No transportation entries.</p> }
            <h3>Waste</h3><p>{{ carbonAssessment.waste.generatedQuantity }} {{ carbonAssessment.waste.unit }} total · {{ carbonAssessment.waste.recycledQuantity }} recycled · {{ carbonAssessment.waste.landfilledQuantity }} landfilled · {{ carbonAssessment.waste.incineratedQuantity }} incinerated · {{ carbonAssessment.waste.otherDisposalQuantity }} other ({{ carbonAssessment.waste.otherDisposalMethod || 'method not specified' }})</p>
            <h3>Water and wastewater</h3><p>{{ carbonAssessment.water.quantity }} {{ carbonAssessment.water.unit }} water · Source {{ carbonAssessment.water.source || '—' }} · Treatment {{ carbonAssessment.water.wastewaterTreatment || '—' }} · Wastewater {{ carbonAssessment.water.wastewaterQuantity ?? '—' }} m³</p>
            @if (carbonEvidenceIds().length) {
              <h3>Linked carbon evidence</h3><div class="verifier-evidence">@for (documentId of carbonEvidenceIds(); track documentId) { <button type="button" (click)="openDocument(documentId, carbonEvidenceName(documentId))">Open {{ carbonEvidenceName(documentId) }}</button> }</div>
            } @else { <p class="verifier-muted">No carbon activity evidence is linked.</p> }
            @if (carbonAssessment.review.remarks) { <p><strong>Latest carbon-review remarks:</strong> {{ carbonAssessment.review.remarks }}</p> }
            @if (carbonAssessment.review.history?.length) {
              <h3>Earlier carbon review decisions</h3>
              @for (entry of carbonAssessment.review.history; track $index) {
                <div class="verifier-claim-history">{{ entry.status.replaceAll('_', ' ') }} · {{ entry.decidedAt | date:'medium' }}{{ entry.remarks ? ' — ' + entry.remarks : '' }}</div>
              }
            }
            @if (canDecideCarbon) {
              <div class="verifier-form">
                <div class="verifier-field verifier-full"><label for="carbon-remarks">Carbon review remarks (required for revision or rejection)</label><textarea id="carbon-remarks" [(ngModel)]="carbonRemarks" name="carbonRemarks" maxlength="4000"></textarea></div>
                <div class="verifier-actions verifier-full">
                  <button class="verifier-button" type="button" [disabled]="carbonSaving" (click)="decideCarbon('ACCEPTED')">Accept assessment</button>
                  <button class="verifier-button reject" type="button" [disabled]="carbonSaving" (click)="decideCarbon('REJECTED')">Reject carbon assessment</button>
                  <button class="verifier-button revision" type="button" [disabled]="carbonSaving" (click)="decideCarbon('REVISION_REQUIRED')">Request carbon revisions</button>
                </div>
              </div>
            }
          }
        </section>

        @if (canDecide) {
          <section class="verifier-form-panel">
            <h2>Overall product decision</h2>
            <p class="verifier-muted">Accepting requires every claim to be accepted. Rejection or revision requires clear remarks for the supplier.</p>
            <div class="verifier-form" style="margin-top:13px">
              <div class="verifier-field verifier-full"><label for="decision-remarks">Decision remarks</label><textarea id="decision-remarks" [(ngModel)]="decisionRemarks" name="decisionRemarks" maxlength="4000" placeholder="Explain the overall outcome. Required for rejection and revision requests."></textarea></div>
              <div class="verifier-actions verifier-full">
                <button class="verifier-button" type="button" [disabled]="!canAccept" (click)="decideProduct('ACCEPTED')">Accept product</button>
                <button class="verifier-button reject" type="button" [disabled]="hasPendingClaims" (click)="decideProduct('REJECTED')">Reject product</button>
                <button class="verifier-button revision" type="button" (click)="decideProduct('REVISION_REQUIRED')">Request product revision</button>
              </div>
              @if (hasPendingClaims) { <p class="verifier-muted verifier-full">Review each pending claim before rejecting or accepting the overall product.</p> }
            </div>
          </section>
        }
      }
    </section>
  `,
  styleUrl: './verifier-review.component.scss',
})
export class VerifierReviewComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(VerifierApiService);
  private readonly carbonApi = inject(CarbonApiService);
  private readonly productId = this.route.snapshot.paramMap.get('productId') ?? '';
  protected product: VerifierProductDetails | null = null;
  protected loading = true;
  protected error = '';
  protected success = '';
  protected decisionRemarks = '';
  protected claimRemarks: Record<string, string> = {};
  protected imagePreview: string | null = null;
  protected qrImageUrl = '';
  protected carbonAssessment: CarbonAssessment | null = null;
  protected carbonLoading = false;
  protected carbonSaving = false;
  protected carbonRemarks = '';

  protected get canDecide(): boolean { return this.product?.status === 'UNDER_REVIEW'; }
  protected get hasPendingClaims(): boolean { return Boolean(this.product?.claims.some((claim) => claim.status === 'PENDING')); }
  protected get canAccept(): boolean {
    return Boolean(this.product?.claims.length && this.product.claims.every((claim) => claim.status === 'ACCEPTED'));
  }
  protected get canDecideCarbon(): boolean {
    return this.carbonAssessment?.review.status === 'PENDING_REVIEW';
  }
  ngOnInit(): void { this.load(); }

  ngOnDestroy(): void {
    if (this.imagePreview) URL.revokeObjectURL(this.imagePreview);
    if (this.qrImageUrl) URL.revokeObjectURL(this.qrImageUrl);
  }

  protected copyQrLink(): void {
    const publicUrl = this.product?.qr?.publicUrl;
    if (!publicUrl) return;
    navigator.clipboard.writeText(publicUrl).then(
      () => { this.success = 'Public product link copied.'; },
      () => { this.error = 'Could not copy the link. Copy the displayed URL manually.'; },
    );
  }

  protected downloadQr(): void {
    if (!this.product?.qr) return;
    this.api.downloadProductQr(this.product.id).subscribe({
      next: (blob) => saveBlob(blob, 'veritrace-product-qr.png'),
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not download the QR code.'); },
    });
  }

  protected setClaimRemarks(claimId: string, event: Event): void {
    this.claimRemarks[claimId] = (event.target as HTMLTextAreaElement).value;
  }

  protected carbonEvidenceIds(): string[] {
    const assessment = this.carbonAssessment;
    if (!assessment) return [];
    const ids = [
      ...assessment.electricity.evidenceDocumentIds,
      ...assessment.fuels.flatMap((item) => item.evidenceDocumentIds),
      ...assessment.materials.flatMap((item) => item.evidenceDocumentIds),
      ...assessment.transportation.flatMap((item) => item.evidenceDocumentIds),
      ...assessment.waste.evidenceDocumentIds,
      ...assessment.water.evidenceDocumentIds,
    ];
    return [...new Set(ids)];
  }

  protected carbonEvidenceName(documentId: string): string {
    return this.product?.documents.find((document) => document.id === documentId)?.fileName ?? 'Carbon evidence';
  }

  protected decideCarbon(status: Exclude<CarbonReviewStatus, 'PENDING_REVIEW'>): void {
    const remarks = this.carbonRemarks.trim();
    if (status !== 'ACCEPTED' && !remarks) {
      this.error = 'Provide remarks before rejecting the carbon assessment or requesting revisions.';
      return;
    }
    this.error = '';
    this.success = '';
    this.carbonSaving = true;
    this.carbonApi.decideAssessment(this.productId, status, remarks).subscribe({
      next: ({ assessment }) => {
        this.carbonAssessment = assessment;
        this.carbonRemarks = '';
        this.carbonSaving = false;
        this.success = `Carbon assessment ${status.replaceAll('_', ' ').toLowerCase()} decision recorded.`;
      },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'Could not save carbon assessment decision.');
        this.carbonSaving = false;
      },
    });
  }

  protected decideClaim(claimId: string, decision: ClaimVerificationDecision): void {
    const remarks = this.claimRemarks[claimId]?.trim() ?? '';
    if (decision !== 'ACCEPTED' && !remarks) {
      this.error = 'Provide a reason before rejecting a claim or requesting a claim revision.';
      return;
    }
    const label = decision === 'ACCEPTED' ? 'accept' : decision === 'REJECTED' ? 'reject' : 'request revisions for';
    if (!window.confirm(`Confirm that you want to ${label} this sustainability claim?`)) return;
    this.error = '';
    this.success = '';
    this.api.decideClaim(this.productId, claimId, decision, remarks || undefined).subscribe({
      next: () => { this.success = 'Claim decision saved to verification history.'; this.load(); },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not save claim decision.'); },
    });
  }

  protected decideProduct(decision: ProductVerificationDecision): void {
    const remarks = this.decisionRemarks.trim();
    if (decision !== 'ACCEPTED' && !remarks) {
      this.error = 'Provide remarks before rejecting the product or requesting revisions.';
      return;
    }
    if (decision === 'ACCEPTED' && !this.canAccept) {
      this.error = 'Every sustainability claim must be accepted before accepting the product.';
      return;
    }
    const label = decision === 'ACCEPTED' ? 'accept' : decision === 'REJECTED' ? 'reject' : 'request revisions for';
    if (!window.confirm(`Confirm the decision to ${label} "${this.product?.name}"?`)) return;
    this.error = '';
    this.success = '';
    this.api.decideProduct(this.productId, decision, remarks || undefined).subscribe({
      next: (result) => {
        this.success = result.message;
        this.load();
      },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not record product decision.'); },
    });
  }

  protected openDocument(documentId: string, fileName: string): void {
    this.api.downloadDocument(documentId).subscribe({
      next: (blob) => {
        if (blob.type.startsWith('image/')) {
          if (this.imagePreview) URL.revokeObjectURL(this.imagePreview);
          this.imagePreview = URL.createObjectURL(blob);
          return;
        }
        saveBlob(blob, fileName);
      },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not open supporting document.'); },
    });
  }

  private load(): void {
    this.loading = true;
    this.api.getProduct(this.productId).subscribe({
      next: (product) => {
        this.product = product;
        this.loading = false;
        this.carbonLoading = true;
        this.carbonApi.getVerifierAssessment(product.id).subscribe({
          next: ({ assessment }) => {
            this.carbonAssessment = assessment;
            this.carbonLoading = false;
          },
          error: (error: unknown) => {
            this.error = verifierErrorMessage(error, 'Could not load the carbon assessment.');
            this.carbonLoading = false;
          },
        });
        if (this.qrImageUrl) URL.revokeObjectURL(this.qrImageUrl);
        this.qrImageUrl = '';
        if (product.status === 'ACCEPTED' && product.qr?.status === 'ACTIVE') {
          this.api.downloadProductQr(product.id).subscribe({
            next: (blob) => { this.qrImageUrl = URL.createObjectURL(blob); },
            error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load the product QR code.'); },
          });
        }
      },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load product for review.'); this.loading = false; },
    });
  }
}
