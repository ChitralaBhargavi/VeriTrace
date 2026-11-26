import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ManagerDocument, ManagerProductDetails } from '../models/manager.model';
import { ManagerApiService } from '../services/manager-api.service';
import { saveBlob, verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-manager-product-details',
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">READ-ONLY PRODUCT DETAILS</span><h1>{{ product?.name ?? 'Product details' }}</h1><p>Product, sustainability and verification information. No changes can be made from this workspace.</p></div><a class="verifier-button secondary" routerLink="/manager/catalogue">Back to catalogue</a></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (loading) { <div class="verifier-empty" role="status">Loading product details…</div> }
      @else if (product) {
        <div class="verifier-detail-top"><span class="verifier-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span><span>Submitted {{ product.submittedAt ? (product.submittedAt | date:'mediumDate') : '—' }}</span><span>Last updated {{ product.updatedAt | date:'mediumDate' }}</span></div>
        <section class="verifier-panel"><h2>Public traceability QR</h2>
          @if (product.status === 'ACCEPTED' && product.qr?.status === 'ACTIVE') {
            <p class="verifier-muted">Active · Generated after successful independent verification.</p>
            @if (qrSuccess) { <div class="verifier-alert success" role="status">{{ qrSuccess }}</div> }
            @if (qrImageUrl) { <img class="verifier-image-preview" [src]="qrImageUrl" alt="VeriTrace public product QR code"> }
            <div class="verifier-info"><span>Public product URL</span><strong>{{ product.qr?.publicUrl }}</strong></div>
            <div class="verifier-actions" style="margin-top:12px"><button class="verifier-button secondary" type="button" (click)="copyQrLink()">Copy link</button><button class="verifier-button secondary" type="button" (click)="downloadQr()">Download PNG</button></div>
          } @else { <div class="verifier-empty">QR code will be available after successful verification.</div> }
        </section>
        @if (product.imageDocumentId) { <div class="verifier-panel"><h2>Product image</h2>@if (imageUrl) { <img class="verifier-image-preview" [src]="imageUrl" [alt]="product.name"> } @else { <button class="verifier-button secondary" type="button" (click)="download(product.documents.find(isProductImage))">Load product image</button> }</div> }
        <section class="verifier-panel"><h2>Product information</h2><div class="verifier-info-grid">
          <div class="verifier-info"><span>Product name</span><strong>{{ product.name }}</strong></div><div class="verifier-info"><span>Category</span><strong>{{ product.category }}</strong></div>
          <div class="verifier-info verifier-full"><span>Description</span><strong>{{ product.description }}</strong></div>
          <div class="verifier-info"><span>Brand</span><strong>{{ product.brandName || 'Not provided' }}</strong></div><div class="verifier-info"><span>Specifications</span><strong>{{ product.specifications || 'Not provided' }}</strong></div>
          <div class="verifier-info"><span>Manufacturing location</span><strong>{{ product.manufacturingLocation || 'Not provided' }}</strong></div><div class="verifier-info"><span>Raw materials</span><strong>{{ product.materials.length ? product.materials.join(', ') : 'Not provided' }}</strong></div>
          <div class="verifier-info verifier-full"><span>Manufacturing process</span><strong>{{ product.manufacturingProcess || 'Not provided' }}</strong></div><div class="verifier-info verifier-full"><span>Production details</span><strong>{{ product.productionDetails || 'Not provided' }}</strong></div>
        </div></section>
        <section class="verifier-panel"><h2>Supplier / company</h2><div class="verifier-info-grid">
          <div class="verifier-info"><span>Company</span><strong>{{ product.supplier.companyName || product.supplier.name }}</strong></div><div class="verifier-info"><span>Contact</span><strong>{{ product.supplier.name }} · {{ product.supplier.email }}</strong></div>
          <div class="verifier-info"><span>Business category</span><strong>{{ product.supplier.businessCategory || 'Not provided' }}</strong></div><div class="verifier-info"><span>Registration number</span><strong>{{ product.supplier.registrationNumber || 'Not provided' }}</strong></div>
          <div class="verifier-info verifier-full"><span>Address</span><strong>{{ product.supplier.address || 'Not provided' }}</strong></div>
        </div></section>
        <section class="verifier-panel"><h2>Sustainability claims</h2>
          @if (!product.claims.length) { <div class="verifier-empty">No sustainability claims are attached.</div> }
          @for (claim of product.claims; track claim.id) {
            <article class="verifier-claim"><div class="verifier-heading"><h3>{{ claim.title }}</h3><span class="verifier-status" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></div><div class="verifier-claim-meta"><span>{{ claim.category }}</span><span>Evidence {{ claim.requiresEvidence ? 'required' : 'optional' }}</span></div><p>{{ claim.description }}</p><p>{{ claim.supportingExplanation }}</p>
              @if (claim.evidence.length) { <div class="verifier-evidence">@for (doc of claim.evidence; track doc.id) { <button type="button" (click)="download(doc)">{{ doc.fileName }} · Download</button> }</div> }
              @for (decision of claim.decisionHistory; track $index) { <div class="verifier-claim-history"><strong>{{ decision.decision }}</strong> · {{ decision.verifier }} · {{ decision.decidedAt | date:'medium' }} @if (decision.remarks) { <p>{{ decision.remarks }}</p> }</div> }
            </article>
          }
        </section>
        <section class="verifier-panel"><h2>Supporting documents</h2>
          @if (!product.documents.length) { <div class="verifier-empty">No supporting documents are attached.</div> }
          @else { <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Document</th><th>Category</th><th>Claim</th><th>Uploaded</th><th></th></tr></thead><tbody>@for (doc of product.documents; track doc.id) { <tr><td>{{ doc.fileName }}</td><td>{{ doc.category }}</td><td>{{ doc.claimTitle || 'Product-level evidence' }}</td><td>{{ doc.createdAt | date:'mediumDate' }}</td><td><button class="verifier-button secondary" type="button" (click)="download(doc)">View / download</button></td></tr>}</tbody></table></div> }
        </section>
        <section class="verifier-panel"><h2>Verification history</h2>
          @if (!product.verificationHistory.length) { <div class="verifier-empty">No verification decisions have been recorded.</div> }
          @for (record of product.verificationHistory; track record.id) {
            <article class="verifier-claim"><div class="verifier-heading"><h3>{{ record.decision.replaceAll('_', ' ') }}</h3><span>{{ record.decidedAt | date:'medium' }}</span></div><p>Verifier: {{ record.verifier }}</p>@if (record.remarks) { <p>{{ record.remarks }}</p> }
              @for (decision of record.claimDecisions; track decision.claimId) { <div class="verifier-claim-history"><strong>{{ decision.claimTitle }}</strong> · {{ decision.decision.replaceAll('_', ' ') }} @if (decision.decidedAt) { · {{ decision.decidedAt | date:'medium' }} } @if (decision.remarks) { <p>{{ decision.remarks }}</p> }</div> }
            </article>
          }
        </section>
      }
    </section>
  `,
  styleUrl: './verifier-products.component.scss',
})
export class ManagerProductDetailsComponent implements OnInit, OnDestroy {
  private readonly api = inject(ManagerApiService);
  private readonly route = inject(ActivatedRoute);
  protected product: ManagerProductDetails | null = null;
  protected loading = true;
  protected error = '';
  protected imageUrl = '';
  protected qrImageUrl = '';
  protected qrSuccess = '';

  ngOnInit(): void {
    const productId = this.route.snapshot.paramMap.get('productId');
    if (!productId) {
      this.error = 'A product identifier is required.';
      this.loading = false;
      return;
    }
    this.api.getProduct(productId).subscribe({
      next: (product) => {
        this.product = product;
        this.loading = false;
        if (product.imageDocumentId) {
          const image = product.documents.find((document) => document.id === product.imageDocumentId);
          if (image) this.loadImage(image);
        }
        if (product.status === 'ACCEPTED' && product.qr?.status === 'ACTIVE') {
          this.api.getQrImage(product.id).subscribe({
            next: (blob) => { this.qrImageUrl = URL.createObjectURL(blob); },
            error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load the product QR code.'); },
          });
        }
      },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'Could not load product details.');
        this.loading = false;
      },
    });
  }

  ngOnDestroy(): void {
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    if (this.qrImageUrl) URL.revokeObjectURL(this.qrImageUrl);
  }

  protected isProductImage(document: ManagerDocument | undefined): document is ManagerDocument {
    return document?.kind === 'PRODUCT_IMAGE';
  }

  protected download(document: ManagerDocument | undefined): void {
    if (!document) return;
    this.api.downloadDocument(document.id).subscribe({
      next: (blob) => saveBlob(blob, document.fileName),
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, `Could not download ${document.fileName}.`);
      },
    });
  }

  private loadImage(document: ManagerDocument): void {
    this.api.downloadDocument(document.id).subscribe({
      next: (blob) => { this.imageUrl = URL.createObjectURL(blob); },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'Could not load the product image.');
      },
    });
  }

  protected copyQrLink(): void {
    const publicUrl = this.product?.qr?.publicUrl;
    if (!publicUrl) return;
    navigator.clipboard.writeText(publicUrl).then(
      () => { this.qrSuccess = 'Public product link copied.'; },
      () => { this.error = 'Could not copy the link. Copy the displayed URL manually.'; },
    );
  }

  protected downloadQr(): void {
    if (!this.product?.qr) return;
    this.api.getQrImage(this.product.id).subscribe({
      next: (blob) => saveBlob(blob, `veritrace-${this.product?.name.replace(/[^\w.-]+/g, '-') ?? 'product'}.png`),
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not download the QR code.'); },
    });
  }
}
