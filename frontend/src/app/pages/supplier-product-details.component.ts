import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SupplierProductDetails } from '../models/supplier.model';
import { UploadedDocument } from '../models/uploaded-document.model';
import { CarbonAssessment } from '../models/carbon.model';
import { SupplierApiService } from '../services/supplier-api.service';
import { CarbonApiService } from '../services/carbon-api.service';
import { VerificationClaimApiService } from '../services/verification-claim-api.service';
import { VerificationClaimSummary } from '../models/verification-claim.model';
import { supplierErrorMessage } from './supplier-page-utils';

@Component({
  selector: 'app-supplier-product-details',
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">PRODUCT DETAILS</span><h1>{{ product?.name || 'Product details' }}</h1><p>Review product information, claims, supporting documents and submission status.</p></div>
        @if (product && canEdit) { <div class="supplier-actions"><a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'edit']">Edit product</a><a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'carbon']">Carbon assessment</a><button class="supplier-button" type="button" (click)="submit()" [disabled]="saving || carbonLoading || submissionRequirements.length > 0">{{ saving ? 'Submitting…' : 'Submit for verification' }}</button></div> }
        @if (product && !canEdit) { <a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'carbon']">View carbon assessment</a> }
      </header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (success) { <div class="supplier-alert success" role="status">{{ success }}</div> }
      @if (loading) { <div class="supplier-empty">Loading product details…</div> } @else if (product) {
        @if (verificationClaim) {
          <section class="supplier-panel">
            <div class="supplier-section-heading"><h2>Verification claim</h2><span class="supplier-status" [attr.data-status]="verificationClaim.status">{{ verificationClaim.status.replaceAll('_', ' ') }}</span></div>
            <p>Claim {{ verificationClaim.id }} · Cycle {{ verificationClaim.cycle }} · Submitted {{ verificationClaim.submittedAt | date:'medium' }}</p>
            <p><strong>Review status:</strong> {{ verificationClaim.assignedVerifier?.name ? 'In review with ' + verificationClaim.assignedVerifier?.name : verificationClaim.status === 'PENDING_ASSIGNMENT' ? 'Waiting for an approved verifier to start review' : 'Not provided' }}</p>
            @if (verificationClaim.review) { <p><strong>Review comments:</strong> {{ verificationClaim.review.comments }}</p>@if (verificationClaim.review.rejectionReason) { <p><strong>Rejection reason:</strong> {{ verificationClaim.review.rejectionReason }}</p> } }
            <a class="supplier-button secondary" routerLink="/supplier/verification-claims" [queryParams]="{ claimId: verificationClaim.id }">View claim progress</a>
          </section>
        }
        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Product record</h2><span class="supplier-status" [attr.data-status]="product.status">{{ product.status.replace('_', ' ') }}</span></div>
          <div class="supplier-details">
            <div class="supplier-detail"><span>Category</span><strong>{{ product.category }}</strong></div>
            <div class="supplier-detail"><span>Brand</span><strong>{{ product.brandName || '—' }}</strong></div>
            <div class="supplier-detail"><span>Manufacturing location</span><strong>{{ product.manufacturingLocation || '—' }}</strong></div>
            <div class="supplier-detail"><span>Raw materials</span><strong>{{ product.materials.join(', ') || '—' }}</strong></div>
            <div class="supplier-detail" style="grid-column:1/-1"><span>Description</span><strong>{{ product.description }}</strong></div>
            <div class="supplier-detail" style="grid-column:1/-1"><span>Specifications</span><strong>{{ product.specifications || '—' }}</strong></div>
            <div class="supplier-detail" style="grid-column:1/-1"><span>Manufacturing process</span><strong>{{ product.manufacturingProcess || '—' }}</strong></div>
            <div class="supplier-detail" style="grid-column:1/-1"><span>Production details</span><strong>{{ product.productionDetails || '—' }}</strong></div>
            <div class="supplier-detail"><span>Submitted</span><strong>{{ product.submittedAt ? (product.submittedAt | date:'medium') : 'Not submitted' }}</strong></div>
            <div class="supplier-detail"><span>Verifier remarks</span><strong>{{ product.verifierRemarks || 'No verifier remarks yet.' }}</strong></div>
          </div>
          @if (product.imageDocumentId) { <div class="supplier-actions" style="margin-top:14px"><button class="supplier-button secondary" type="button" (click)="viewDocument(product.imageDocumentId!)">View product image</button></div> }
          @if (!canEdit) { <p class="supplier-muted" style="margin-top:13px">This product is locked while it is under review. Changes are available only when the verifier requests revisions.</p> }
        </section>
        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Public traceability QR</h2>@if (product.qr?.status === 'ACTIVE' && product.status === 'ACCEPTED') { <span class="supplier-status" data-status="ACCEPTED">ACTIVE</span> }</div>
          @if (product.qr?.status === 'ACTIVE' && product.status === 'ACCEPTED') {
            <p class="supplier-muted">This QR code was enabled after independent verification. Anyone with the link can view the product's public verification summary.</p>
            @if (qrImageUrl) { <img class="supplier-qr-image" [src]="qrImageUrl" alt="VeriTrace public product QR code"> }
            <div class="supplier-detail"><span>Public product URL</span><strong>{{ product.qr?.publicUrl }}</strong></div>
            <div class="supplier-actions" style="margin-top:12px"><button class="supplier-button secondary" type="button" (click)="copyQrLink()">Copy link</button><button class="supplier-button secondary" type="button" (click)="downloadQr()">Download PNG</button></div>
          } @else { <div class="supplier-empty">QR code will be available after successful verification.</div> }
        </section>

        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Carbon assessment</h2>@if (carbonAssessment) { <span class="supplier-status" [attr.data-status]="carbonAssessment.review.status">{{ carbonAssessment.review.status.replaceAll('_', ' ') }}</span> }</div>
          @if (carbonLoading) { <div class="supplier-empty" role="status">Loading linked carbon assessment…</div> }
          @else if (carbonError) { <div class="supplier-alert" role="alert">{{ carbonError }}</div> }
          @else if (carbonAssessment) {
            @if (carbonAssessment.productId !== product.id) {
              <div class="supplier-alert" role="alert">The assessment returned by the backend is linked to a different product. Its results are hidden; contact an administrator.</div>
            } @else {
            <p><strong>Linked assessment:</strong> {{ product.name }} · Batch {{ carbonAssessment.productionBatchId }}</p>
            <p><strong>Product assessment reference:</strong> {{ product.carbonAssessmentId || carbonAssessment.id || 'Not attached' }}</p>
            <h3>Production details</h3>
            <div class="supplier-details">
              <div class="supplier-detail"><span>Manufacturing location</span><strong>{{ carbonAssessment.manufacturingLocation }}</strong></div>
              <div class="supplier-detail"><span>Reporting period</span><strong>{{ carbonAssessment.reportingPeriodStart | date:'mediumDate' }} – {{ carbonAssessment.reportingPeriodEnd | date:'mediumDate' }}</strong></div>
              <div class="supplier-detail"><span>Production quantity</span><strong>{{ carbonAssessment.productionQuantity }} {{ carbonAssessment.productionUnit }}</strong></div>
              <div class="supplier-detail"><span>Batch size</span><strong>{{ carbonAssessment.batchSize ?? '—' }}</strong></div>
            </div>
            <h3>Electricity</h3>
            <p>{{ carbonAssessment.electricity.quantityKwh }} kWh · {{ carbonAssessment.electricity.source }} · {{ carbonAssessment.electricity.renewablePercentage }}% renewable</p>
            @for (document of carbonEvidenceDocuments(carbonAssessment.electricity.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
            <h3>Fuel</h3>
            @for (fuel of carbonAssessment.fuels; track $index) {
              <article class="supplier-claim"><strong>{{ fuel.key }}: {{ fuel.quantity }} {{ fuel.unit }}</strong>
                @for (document of carbonEvidenceDocuments(fuel.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
              </article>
            } @empty { <p class="supplier-muted">No fuel entries.</p> }
            <h3>Raw materials</h3>
            @for (material of carbonAssessment.materials; track $index) {
              <article class="supplier-claim"><strong>{{ material.key }}</strong><p>{{ material.category }} · {{ material.quantity }} {{ material.unit }} · {{ material.recycledPercentage }}% recycled · Supplier: {{ material.supplier || '—' }}</p>
                @for (document of carbonEvidenceDocuments(material.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
              </article>
            } @empty { <p class="supplier-muted">No raw material entries.</p> }
            <h3>Transportation</h3>
            @for (transport of carbonAssessment.transportation; track $index) {
              <article class="supplier-claim"><strong>{{ transport.origin || 'Origin not specified' }} → {{ transport.destination || 'Destination not specified' }}</strong><p>{{ transport.mode }} · {{ transport.distanceKm }} km · {{ transport.cargoTonnes }} tonnes · {{ transport.trips }} trips</p>
                @for (document of carbonEvidenceDocuments(transport.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
              </article>
            } @empty { <p class="supplier-muted">No transportation entries.</p> }
            <h3>Waste</h3>
            <p>{{ carbonAssessment.waste.generatedQuantity }} {{ carbonAssessment.waste.unit }} total · {{ carbonAssessment.waste.recycledQuantity }} recycled · {{ carbonAssessment.waste.landfilledQuantity }} landfilled · {{ carbonAssessment.waste.incineratedQuantity }} incinerated · {{ carbonAssessment.waste.otherDisposalQuantity }} other ({{ carbonAssessment.waste.otherDisposalMethod || 'method not specified' }})</p>
            @for (document of carbonEvidenceDocuments(carbonAssessment.waste.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
            <h3>Water and wastewater</h3>
            <p>{{ carbonAssessment.water.quantity }} {{ carbonAssessment.water.unit }} water · Source: {{ carbonAssessment.water.source || '—' }} · Treatment: {{ carbonAssessment.water.wastewaterTreatment || '—' }} · Wastewater: {{ carbonAssessment.water.wastewaterQuantity ?? '—' }} m³</p>
            @for (document of carbonEvidenceDocuments(carbonAssessment.water.evidenceDocumentIds); track document.id) { <button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">View {{ document.fileName }}</button> }
            @if (canEdit || carbonAssessment.review.status === 'REVISION_REQUIRED') { <a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'carbon']">Edit linked assessment</a> }
            @else { <a class="supplier-button secondary" [routerLink]="['/supplier/products', product.id, 'carbon']">View linked assessment</a> }
            }
          } @else {
            <p class="supplier-muted">{{ product.carbonAssessmentId ? 'The saved product assessment reference could not be resolved.' : 'No carbon assessment is attached yet.' }} Add or repair one before submitting this product for verifier review.</p>
            @if (canEdit) { <a class="supplier-button" [routerLink]="['/supplier/products', product.id, 'carbon']">Create carbon assessment</a> }
          }
          @if (canEdit && !carbonLoading && submissionRequirements.length > 0) {
            <div class="supplier-alert" role="status">
              <strong>Submission requirements remaining:</strong>
              <ul>@for (requirement of submissionRequirements; track requirement) { <li>{{ requirement }}</li> }</ul>
            </div>
          }
        </section>

        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Sustainability claims ({{ product.claims.length }})</h2></div>
          @for (claim of product.claims; track claim.id) {
            <article class="supplier-claim">
              <div class="supplier-section-heading"><h3>{{ claim.title }}</h3><span class="supplier-status" [attr.data-status]="claim.status">{{ claim.status }}</span></div>
              <div class="supplier-claim-meta"><span>{{ claim.category }}</span><span>Evidence {{ claim.requiresEvidence ? 'required' : 'optional' }}</span><span>{{ evidenceCount(claim.id) }} file(s)</span></div>
              <p>{{ claim.description }}</p><p>{{ claim.supportingExplanation }}</p>
              @if (canEdit) { <div class="supplier-actions"><button class="supplier-button secondary" type="button" (click)="editClaim(claim.id)">Edit claim</button><button class="supplier-button danger" type="button" (click)="removeClaim(claim.id)">Delete claim</button></div> }
            </article>
          } @empty { <div class="supplier-empty">Add at least one sustainability claim before submitting this product.</div> }
          @if (canEdit) {
            <form class="supplier-form" [formGroup]="claimForm" (ngSubmit)="saveClaim()">
              <div class="supplier-field"><label for="claimTitle">{{ editingClaimId ? 'Edit claim title' : 'New claim title' }} *</label><input id="claimTitle" formControlName="title" maxlength="160"></div>
              <div class="supplier-field"><label for="claimCategory">Claim category *</label><input id="claimCategory" formControlName="category" maxlength="100" placeholder="e.g. Materials"></div>
              <div class="supplier-field full"><label for="claimDescription">Claim description *</label><textarea id="claimDescription" formControlName="description"></textarea></div>
              <div class="supplier-field full"><label for="claimExplanation">Supporting explanation *</label><textarea id="claimExplanation" formControlName="supportingExplanation"></textarea></div>
              <label class="supplier-check supplier-field full"><input type="checkbox" formControlName="requiresEvidence"> Supporting evidence is required for this claim</label>
              <div class="supplier-actions supplier-field full"><button class="supplier-button" type="submit" [disabled]="saving">{{ editingClaimId ? 'Save claim changes' : 'Add sustainability claim' }}</button>@if (editingClaimId) { <button class="supplier-button secondary" type="button" (click)="cancelEdit()">Cancel edit</button> }</div>
            </form>
          }
        </section>

        <section class="supplier-panel">
          <div class="supplier-section-heading"><h2>Supporting documents ({{ product.documents.length }})</h2></div>
          @if (product.documents.length) {
            <div class="supplier-table-wrap"><table class="supplier-table"><thead><tr><th>File</th><th>Category</th><th>Type</th><th>Size</th><th>Uploaded</th><th>Actions</th></tr></thead><tbody>
              @for (document of product.documents; track document.id) { <tr><td>{{ document.fileName }}</td><td>{{ document.category }}</td><td>{{ document.kind }}</td><td>{{ (document.size / 1024).toFixed(0) }} KB</td><td>{{ document.createdAt | date:'mediumDate' }}</td><td><div class="supplier-actions"><button class="supplier-button secondary" type="button" (click)="viewDocument(document.id)">Download</button>@if (canEdit) { <button class="supplier-button danger" type="button" (click)="removeDocument(document.id)">Remove</button> }</div></td></tr> }
            </tbody></table></div>
          } @else { <div class="supplier-empty">No supporting documents have been uploaded.</div> }
          @if (canEdit) {
            <form class="supplier-form" style="margin-top:15px" [formGroup]="documentForm" (ngSubmit)="uploadDocument()">
              <div class="supplier-field"><label for="documentCategory">Document category *</label><input id="documentCategory" formControlName="category" maxlength="80" placeholder="Certificate, report, evidence"></div>
              <div class="supplier-field"><label for="claimEvidence">Related claim (optional)</label><select id="claimEvidence" formControlName="claimId"><option value="">General supporting document</option>@for (claim of product.claims; track claim.id) { <option [value]="claim.id">{{ claim.title }}</option> }</select></div>
              <div class="supplier-field full"><label for="evidenceFile">Choose PDF, JPG or PNG (max 5 MB) *</label><input id="evidenceFile" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="chooseDocument($event)"><small>{{ documentFile?.name || 'Files are stored privately and served through authenticated download.' }}</small></div>
              <div class="supplier-actions supplier-field full"><button class="supplier-button" type="submit" [disabled]="saving || !documentFile">{{ saving ? 'Uploading…' : 'Upload supporting document' }}</button></div>
            </form>
          }
        </section>
      }
    </section>
  `,
  styleUrl: './supplier-product-details.component.scss',
})
export class SupplierProductDetailsComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly supplierApi = inject(SupplierApiService);
  private readonly carbonApi = inject(CarbonApiService);
  private readonly claimApi = inject(VerificationClaimApiService);
  private readonly productId = this.route.snapshot.paramMap.get('productId') ?? '';
  protected product: SupplierProductDetails | null = null;
  protected loading = true;
  protected saving = false;
  protected error = '';
  protected success = '';
  protected qrImageUrl = '';
  protected carbonAssessment: CarbonAssessment | null = null;
  protected verificationClaim: VerificationClaimSummary | null = null;
  protected carbonLoading = true;
  protected carbonError = '';
  protected editingClaimId: string | null = null;
  protected documentFile: File | null = null;
  protected readonly claimForm = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    description: ['', [Validators.required, Validators.maxLength(2000)]],
    category: ['', [Validators.required, Validators.maxLength(100)]],
    supportingExplanation: ['', [Validators.required, Validators.maxLength(2000)]],
    requiresEvidence: [true],
  });
  protected readonly documentForm = this.formBuilder.nonNullable.group({
    category: ['', [Validators.required, Validators.maxLength(80)]],
    claimId: [''],
  });
  protected get canEdit(): boolean {
    return this.product?.status === 'DRAFT' || this.product?.status === 'REVISION_REQUIRED';
  }

  protected get submissionRequirements(): string[] {
    const requirements: string[] = [];
    const product = this.product;
    if (!product) return ['Product details are still loading.'];
    if (!product.name.trim() || !product.description.trim() || !product.category.trim()) {
      requirements.push('Product name, description and category are required.');
    }
    if (product.claims.length === 0) {
      requirements.push('Add at least one sustainability claim.');
    }
    for (const claim of product.claims.filter((item) => item.requiresEvidence)) {
      if (this.evidenceCount(claim.id) === 0) {
        requirements.push(`Upload supporting evidence for claim "${claim.title}".`);
      }
    }
    if (!this.carbonAssessment) {
      requirements.push('Save and attach a carbon assessment to this product.');
      return requirements;
    }
    if (this.carbonAssessment.productId !== product.id) {
      requirements.push('The carbon assessment belongs to a different product.');
      return requirements;
    }
    if (product.carbonAssessmentId !== this.carbonAssessment.id) {
      requirements.push('The product assessment reference does not match the saved assessment; reload or reattach it.');
    }
    const evidenceRows: Array<{ name: string; documentIds: string[] }> = [];
    if ((this.carbonAssessment.electricity.quantityKwh ?? 0) > 0) {
      evidenceRows.push({ name: 'electricity', documentIds: this.carbonAssessment.electricity.evidenceDocumentIds });
    }
    this.carbonAssessment.fuels.filter((row) => (row.quantity ?? 0) > 0)
      .forEach((row) => evidenceRows.push({ name: `fuel ${row.key}`, documentIds: row.evidenceDocumentIds }));
    this.carbonAssessment.materials.filter((row) => (row.quantity ?? 0) > 0)
      .forEach((row) => evidenceRows.push({ name: `material ${row.key}`, documentIds: row.evidenceDocumentIds }));
    this.carbonAssessment.transportation.filter((row) => (row.distanceKm ?? 0) > 0 && (row.cargoTonnes ?? 0) > 0)
      .forEach((row) => evidenceRows.push({ name: `${row.mode} transportation`, documentIds: row.evidenceDocumentIds }));
    if ((this.carbonAssessment.waste.generatedQuantity ?? 0) > 0) {
      evidenceRows.push({ name: 'waste management', documentIds: this.carbonAssessment.waste.evidenceDocumentIds });
    }
    if ((this.carbonAssessment.water.quantity ?? 0) > 0 || (this.carbonAssessment.water.wastewaterQuantity ?? 0) > 0) {
      evidenceRows.push({ name: 'water and wastewater', documentIds: this.carbonAssessment.water.evidenceDocumentIds });
    }
    evidenceRows.filter((row) => row.documentIds.length === 0)
      .forEach((row) => requirements.push(`Upload evidence for ${row.name}.`));
    return [...new Set(requirements)];
  }

  protected carbonEvidenceDocuments(ids: string[]): UploadedDocument[] {
    return this.product?.documents.filter((document) => ids.includes(document.id)) ?? [];
  }

  ngOnInit(): void {
    const navigationState = window.history.state as { carbonAssessmentAttached?: boolean };
    if (navigationState.carbonAssessmentAttached) {
      this.success = 'Carbon assessment saved and attached to this product. Product details and assessment status are refreshed below.';
    }
    this.load();
  }

  ngOnDestroy(): void {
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
    this.supplierApi.downloadProductQr(this.product.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `veritrace-${this.product?.name.replace(/[^\w.-]+/g, '-') ?? 'product'}.png`;
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not download the QR code.'); },
    });
  }

  protected evidenceCount(claimId: string): number {
    return this.product?.documents.filter((document) => document.claimId === claimId && document.kind === 'EVIDENCE').length ?? 0;
  }

  protected saveClaim(): void {
    if (!this.product || !this.canEdit || this.claimForm.invalid) {
      this.claimForm.markAllAsTouched();
      this.error = 'Complete all required sustainability claim fields.';
      return;
    }
    this.error = '';
    this.success = '';
    this.saving = true;
    const request = this.editingClaimId
      ? this.supplierApi.updateClaim(this.product.id, this.editingClaimId, this.claimForm.getRawValue())
      : this.supplierApi.addClaim(this.product.id, this.claimForm.getRawValue());
    request.subscribe({
      next: () => { this.success = this.editingClaimId ? 'Claim updated.' : 'Claim added.'; this.cancelEdit(); this.load(); },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not save sustainability claim.'); this.saving = false; },
    });
  }

  protected editClaim(claimId: string): void {
    const claim = this.product?.claims.find((item) => item.id === claimId);
    if (!claim || !this.canEdit) return;
    this.editingClaimId = claimId;
    this.claimForm.patchValue({
      title: claim.title,
      description: claim.description,
      category: claim.category,
      supportingExplanation: claim.supportingExplanation,
      requiresEvidence: claim.requiresEvidence,
    });
  }

  protected cancelEdit(): void {
    this.editingClaimId = null;
    this.claimForm.reset({ title: '', description: '', category: '', supportingExplanation: '', requiresEvidence: true });
  }

  protected removeClaim(claimId: string): void {
    if (!this.product || !this.canEdit || !window.confirm('Delete this sustainability claim?')) return;
    this.supplierApi.deleteClaim(this.product.id, claimId).subscribe({
      next: () => { this.success = 'Claim deleted.'; this.load(); },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not delete claim.'); },
    });
  }

  protected chooseDocument(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (file && file.size > 5 * 1024 * 1024) {
      this.error = 'Documents must be 5 MB or smaller.';
      this.documentFile = null;
      (event.target as HTMLInputElement).value = '';
      return;
    }
    if (file && !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      this.error = 'Only PDF, JPG, JPEG and PNG files are supported.';
      this.documentFile = null;
      (event.target as HTMLInputElement).value = '';
      return;
    }
    this.error = '';
    this.documentFile = file;
  }

  protected uploadDocument(): void {
    if (!this.product || !this.canEdit || this.documentForm.invalid || !this.documentFile) {
      this.documentForm.markAllAsTouched();
      this.error = 'Choose a supported file and provide its document category.';
      return;
    }
    this.saving = true;
    const { category, claimId } = this.documentForm.getRawValue();
    this.supplierApi.uploadDocument(this.product.id, this.documentFile, category, 'EVIDENCE', claimId || undefined).subscribe({
      next: () => { this.success = 'Supporting document uploaded.'; this.documentFile = null; this.documentForm.reset({ category: '', claimId: '' }); this.load(); },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not upload document.'); this.saving = false; },
    });
  }

  protected removeDocument(documentId: string): void {
    if (!this.product || !this.canEdit || !window.confirm('Remove this document?')) return;
    this.supplierApi.deleteDocument(this.product.id, documentId).subscribe({
      next: () => { this.success = 'Document removed.'; this.load(); },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not remove document.'); },
    });
  }

  protected viewDocument(documentId: string): void {
    this.supplierApi.downloadDocument(documentId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = this.product?.documents.find((item) => item.id === documentId)?.fileName ?? 'veritrace-document';
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not download document.'); },
    });
  }

  protected submit(): void {
    if (!this.product || !this.canEdit || !window.confirm('Submit this product for independent verification? You will not be able to edit it while it is under review.')) return;
    this.saving = true;
    this.error = '';
    this.supplierApi.submitForVerification(this.product.id).subscribe({
      next: ({ message, claim }) => {
        this.success = message;
        this.verificationClaim = claim;
        this.saving = false;
        this.load();
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Product could not be submitted to the verifier review queue.'); this.saving = false; },
    });
  }

  private load(): void {
    this.supplierApi.getProduct(this.productId).subscribe({
      next: (product) => {
        this.product = product;
        this.loading = false;
        this.saving = false;
        this.carbonLoading = true;
        this.carbonError = '';
        this.carbonApi.getSupplierAssessment(product.id).subscribe({
          next: ({ assessment }) => {
            this.carbonAssessment = assessment;
            this.product = {
              ...product,
              ...(assessment?.id ? { carbonAssessmentId: assessment.id } : {}),
            };
            this.carbonLoading = false;
          },
          error: (error: unknown) => {
            this.carbonError = supplierErrorMessage(error, 'Could not load the linked carbon assessment.');
            this.carbonLoading = false;
          },
        });
        this.claimApi.getSupplierClaims().subscribe({
          next: (claims) => {
            this.verificationClaim = claims.find((claim) => claim.productId === product.id) ?? null;
          },
          error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load the product verification claim.'); },
        });
        if (this.qrImageUrl) URL.revokeObjectURL(this.qrImageUrl);
        this.qrImageUrl = '';
        if (product.qr?.status === 'ACTIVE') {
          this.supplierApi.downloadProductQr(product.id).subscribe({
            next: (blob) => { this.qrImageUrl = URL.createObjectURL(blob); },
            error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load the product QR code.'); },
          });
        }
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load product details.'); this.loading = false; this.saving = false; },
    });
  }
}
