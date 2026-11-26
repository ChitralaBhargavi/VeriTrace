import { DatePipe } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrowserQRCodeReader, IScannerControls } from '@zxing/browser';
import { Observable } from 'rxjs';
import { ManagerProductDetails } from '../models/manager.model';
import { PublicProduct } from '../models/public-product.model';
import { ManagerApiService } from '../services/manager-api.service';
import { PublicProductApiService } from '../services/public-product-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

type ScannedIdentifier = { kind: 'public'; id: string } | { kind: 'product'; id: string };

function parseScannedIdentifier(payload: string): ScannedIdentifier | null {
  const value = payload.trim();
  if (/^[A-Za-z0-9_-]{32}$/.test(value)) return { kind: 'public', id: value };
  if (/^[a-f\d]{24}$/i.test(value)) return { kind: 'product', id: value };

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;

  const publicMatch = url.pathname.match(/^\/verify\/([A-Za-z0-9_-]{32})\/?$/) ??
    url.pathname.match(/^\/api\/public\/products\/([A-Za-z0-9_-]{32})\/?$/) ??
    url.pathname.match(/^\/public\/products\/([A-Za-z0-9_-]{32})\/?$/);
  if (publicMatch) return { kind: 'public', id: publicMatch[1] };

  const productMatch = url.pathname.match(/^\/manager\/products\/([a-f\d]{24})\/?$/i) ??
    url.pathname.match(/^\/products\/([a-f\d]{24})\/?$/i);
  return productMatch ? { kind: 'product', id: productMatch[1] } : null;
}

@Component({
  selector: 'app-manager-qr-scanner',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading">
        <div><span class="verifier-eyebrow">PRODUCT TRACEABILITY</span><h1>QR Scanner</h1><p>Scan a VeriTrace product QR code to retrieve its current record and verification details.</p></div>
      </header>
      @if (message) { <div class="verifier-alert" [class.success]="success" role="status">{{ message }}</div> }
      <section class="verifier-panel">
        <h2>Scan with your camera</h2>
        <div class="qr-camera-frame" [class.is-scanning]="scanning">
          <video #preview class="qr-preview" [hidden]="!scanning" autoplay muted playsinline aria-label="Live QR camera preview"></video>
          @if (scanning) { <div class="qr-scan-guide" aria-hidden="true"><span></span></div> }
          @if (!scanning && !lookupLoading && !publicProduct && !managerProduct) { <p class="verifier-muted">Camera is off. Start scanning to open the camera.</p> }
        </div>
        <div class="verifier-actions">
          @if (scanning) { <button class="verifier-button secondary" type="button" (click)="stopCamera()">Stop scanning</button> }
          @else if (publicProduct || managerProduct || lookupLoading || scannedPayload) {
            <button class="verifier-button" type="button" [disabled]="cameraStarting || lookupLoading" (click)="scanAgain()">{{ cameraStarting ? 'Opening camera…' : 'Scan again' }}</button>
          } @else {
            <button class="verifier-button" type="button" [disabled]="cameraStarting" (click)="startCamera()">{{ cameraStarting ? 'Opening camera…' : 'Start scanning' }}</button>
          }
        </div>
      </section>

      @if (lookupLoading) { <section class="verifier-panel"><p class="verifier-empty" role="status">Looking up the scanned product in VeriTrace…</p></section> }
      @if (publicProduct) {
        <section class="verifier-panel">
          <div class="verifier-heading"><div><span class="verifier-eyebrow">PRODUCT TRACEABILITY RECORD</span><h2>{{ publicProduct.name }}</h2></div><span class="verifier-status" data-status="ACCEPTED">ACCEPTED · VERIFIED</span></div>
          @if (publicImageUrl) { <img class="verifier-image-preview" [src]="publicImageUrl" [alt]="publicProduct.name"> }
          <div class="verifier-info-grid">
            <div class="verifier-info"><span>Category</span><strong>{{ publicProduct.category }}</strong></div>
            <div class="verifier-info"><span>Supplier</span><strong>{{ publicProduct.supplier }}</strong></div>
            <div class="verifier-info"><span>Manufacturing location</span><strong>{{ publicProduct.manufacturingLocation || 'Not recorded' }}</strong></div>
            <div class="verifier-info"><span>Raw materials</span><strong>{{ publicProduct.materials.join(', ') || 'Not recorded' }}</strong></div>
            <div class="verifier-info verifier-full"><span>Description</span><strong>{{ publicProduct.description }}</strong></div>
            <div class="verifier-info verifier-full"><span>Manufacturing details</span><strong>{{ publicProduct.manufacturingProcess || publicProduct.productionDetails || 'Not recorded' }}</strong></div>
          </div>
          <h3>Sustainability claims</h3>
          @for (claim of publicProduct.claims; track claim.title) {
            <article class="verifier-claim"><div class="verifier-heading"><h4>{{ claim.title }}</h4><span class="verifier-status" data-status="ACCEPTED">ACCEPTED</span></div><p>{{ claim.category }} · {{ claim.description }}</p></article>
          } @empty { <p class="verifier-muted">No accepted sustainability claims are published.</p> }
          <h3>Carbon assessment</h3>
          @if (publicProduct.carbonAssessment; as assessment) {
            <div class="verifier-info-grid">
              <div class="verifier-info"><span>Assessment status</span><strong>{{ assessment.status }}</strong></div>
              <div class="verifier-info"><span>Batch</span><strong>{{ assessment.productionBatchId }}</strong></div>
              <div class="verifier-info"><span>Reporting period</span><strong>{{ assessment.reportingPeriodStart | date:'mediumDate' }} – {{ assessment.reportingPeriodEnd | date:'mediumDate' }}</strong></div>
              <div class="verifier-info"><span>Production</span><strong>{{ assessment.productionQuantity }} {{ assessment.productionUnit }}</strong></div>
              <div class="verifier-info"><span>Manufacturing location</span><strong>{{ assessment.manufacturingLocation }}</strong></div>
            </div>
          } @else { <p class="verifier-muted">No separately accepted carbon assessment is available for public display.</p> }
          <h3>Verification status and traceability history</h3>
          <div class="verifier-info"><span>Current status</span><strong>{{ publicProduct.status }} · Verified {{ publicProduct.verifiedAt | date:'medium' }}</strong></div>
          @for (record of publicProduct.verificationHistory; track record.decidedAt) {
            <div class="verifier-claim-history">{{ record.decision.replaceAll('_', ' ') }} · {{ record.decidedAt | date:'medium' }}</div>
          } @empty { <p class="verifier-muted">No additional verification history is available.</p> }
          <p class="verifier-muted">{{ publicProduct.verificationStatement }}</p>
        </section>
      }

      @if (managerProduct) {
        <section class="verifier-panel">
          <div class="verifier-heading"><div><span class="verifier-eyebrow">PRODUCT CATALOGUE RECORD</span><h2>{{ managerProduct.name }}</h2></div><span class="verifier-status" [attr.data-status]="managerProduct.status">{{ managerProduct.status.replaceAll('_', ' ') }}</span></div>
          <div class="verifier-info-grid">
            <div class="verifier-info"><span>Category</span><strong>{{ managerProduct.category }}</strong></div>
            <div class="verifier-info"><span>Supplier</span><strong>{{ managerProduct.supplier.companyName || managerProduct.supplier.name }}</strong></div>
            <div class="verifier-info"><span>Manufacturing location</span><strong>{{ managerProduct.manufacturingLocation || 'Not recorded' }}</strong></div>
            <div class="verifier-info"><span>Raw materials</span><strong>{{ managerProduct.materials.join(', ') || 'Not recorded' }}</strong></div>
            <div class="verifier-info verifier-full"><span>Description</span><strong>{{ managerProduct.description }}</strong></div>
          </div>
          <h3>Sustainability claims</h3>
          @for (claim of managerProduct.claims; track claim.id) {
            <article class="verifier-claim"><div class="verifier-heading"><h4>{{ claim.title }}</h4><span class="verifier-status" [attr.data-status]="claim.status">{{ claim.status.replaceAll('_', ' ') }}</span></div><p>{{ claim.category }} · {{ claim.description }}</p><small>{{ claim.evidence.length }} supporting document(s)</small></article>
          } @empty { <p class="verifier-muted">No sustainability claims are recorded.</p> }
          <h3>Carbon assessment</h3>
          @if (managerProduct.carbonAssessment; as assessment) {
            <div class="verifier-info-grid">
              <div class="verifier-info"><span>Assessment status</span><strong>{{ assessment.status.replaceAll('_', ' ') }}</strong></div>
              <div class="verifier-info"><span>Batch</span><strong>{{ assessment.productionBatchId }}</strong></div>
              <div class="verifier-info"><span>Reporting period</span><strong>{{ assessment.reportingPeriodStart | date:'mediumDate' }} – {{ assessment.reportingPeriodEnd | date:'mediumDate' }}</strong></div>
              <div class="verifier-info"><span>Production</span><strong>{{ assessment.productionQuantity }} {{ assessment.productionUnit }}</strong></div>
              <div class="verifier-info"><span>Manufacturing location</span><strong>{{ assessment.manufacturingLocation }}</strong></div>
            </div>
          } @else { <p class="verifier-muted">No carbon assessment is linked to this product.</p> }
          <h3>Verification and traceability history</h3>
          @for (record of managerProduct.verificationHistory; track record.id) {
            <div class="verifier-claim-history">{{ record.decision.replaceAll('_', ' ') }} · {{ record.decidedAt | date:'medium' }} · {{ record.verifier }}{{ record.remarks ? ' — ' + record.remarks : '' }}</div>
          } @empty { <p class="verifier-muted">No verification history is available.</p> }
          <a class="verifier-button secondary" [routerLink]="['/manager/products', managerProduct.id]">Open product details</a>
        </section>
      }

      <section class="verifier-panel">
        <h2>Upload a QR image</h2>
        <p class="verifier-muted">Choose a PNG or JPEG image containing a VeriTrace QR code.</p>
        <input #imageInput class="qr-file-input" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" (change)="decodeImage($event)">
        <div class="verifier-actions qr-upload-actions">
          <button class="verifier-button secondary" type="button" (click)="imageInput.click()">Upload QR image</button>
          @if (imagePreview) { <button class="verifier-button secondary" type="button" (click)="clearImage(imageInput)">Remove image</button> }
        </div>
        @if (imagePreview) { <img class="qr-image-preview" [src]="imagePreview" alt="Selected QR code image preview"> }
      </section>
      <section class="verifier-panel">
        <h2>Look up a product QR or ID</h2>
        <form class="qr-manual" (submit)="openManual($event)">
          <label class="verifier-field"><span>VeriTrace URL, public QR identifier or MongoDB product ID</span><input name="qrValue" [value]="manualValue" (input)="setManualValue($event)" placeholder="https://…/verify/… or product ID" autocomplete="url" required></label>
          <button class="verifier-button" type="submit" [disabled]="lookupLoading">Look up product</button>
        </form>
        <p class="verifier-muted">Only VeriTrace verification links, product URLs and valid application identifiers are accepted.</p>
      </section>
    </section>
  `,
  styleUrl: './verifier-products.component.scss',
})
export class ManagerQrScannerComponent implements OnDestroy {
  @ViewChild('preview') private preview?: ElementRef<HTMLVideoElement>;
  private readonly reader = new BrowserQRCodeReader();
  private readonly managerApi = inject(ManagerApiService);
  private readonly publicApi = inject(PublicProductApiService);
  private controls: IScannerControls | null = null;
  private stream: MediaStream | null = null;
  private destroyed = false;
  private lookupVersion = 0;
  protected scanning = false;
  protected cameraStarting = false;
  protected lookupLoading = false;
  protected message = '';
  protected success = false;
  protected manualValue = '';
  protected scannedPayload = '';
  protected publicProduct: PublicProduct | null = null;
  protected managerProduct: ManagerProductDetails | null = null;
  protected publicImageUrl = '';
  protected imagePreview = '';
  private imageObjectUrl = '';
  private resolvingPayload = false;

  async startCamera(): Promise<void> {
    if (this.cameraStarting || this.scanning || this.lookupLoading) return;
    this.clearResult();
    if (!navigator.mediaDevices?.getUserMedia) {
      this.message = window.isSecureContext
        ? 'Camera access is not supported by this browser. Upload a QR image or enter a product ID.'
        : 'Camera access requires HTTPS or localhost. Open this page on localhost or enter a product ID.';
      return;
    }
    this.cameraStarting = true;
    try {
      if (!this.preview) throw new Error('Camera preview is unavailable.');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (this.destroyed || !this.cameraStarting) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.scanning = true;
      const controls = await this.reader.decodeFromStream(
        stream,
        this.preview.nativeElement,
        (result) => {
          if (result) void this.lookupPayload(result.getText());
        },
      );
      if (this.scanning && !this.destroyed) this.controls = controls;
      else controls.stop();
    } catch (error) {
      this.stopCamera();
      this.message = this.cameraError(error);
    } finally {
      this.cameraStarting = false;
    }
  }

  async decodeImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.clearResult();
    const supportedType = ['image/png', 'image/jpeg'].includes(file.type) || /\.(png|jpe?g)$/i.test(file.name);
    if (!supportedType || file.size > 5 * 1024 * 1024) {
      this.clearImage(input);
      this.message = 'Choose a PNG or JPG image no larger than 5 MB.';
      return;
    }
    this.revokeImageUrl();
    this.imageObjectUrl = URL.createObjectURL(file);
    this.imagePreview = this.imageObjectUrl;
    try {
      const result = await this.reader.decodeFromImageUrl(this.imageObjectUrl);
      await this.lookupPayload(result.getText());
    } catch {
      this.message = 'No readable QR code was found in that image. Choose another image or enter the product ID manually.';
      this.success = false;
    }
  }

  protected clearImage(input: HTMLInputElement): void {
    input.value = '';
    this.imagePreview = '';
    this.revokeImageUrl();
  }

  stopCamera(): void {
    this.controls?.stop();
    this.controls = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.preview?.nativeElement) this.preview.nativeElement.srcObject = null;
    this.scanning = false;
  }

  scanAgain(): void {
    if (this.lookupLoading || this.cameraStarting) return;
    this.lookupVersion++;
    this.clearResult();
    void this.startCamera();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.lookupVersion++;
    this.cameraStarting = false;
    this.stopCamera();
    this.revokeImageUrl();
    if (this.publicImageUrl) URL.revokeObjectURL(this.publicImageUrl);
  }

  protected setManualValue(event: Event): void {
    this.manualValue = (event.target as HTMLInputElement).value;
  }

  protected openManual(event: Event): void {
    event.preventDefault();
    void this.lookupPayload(this.manualValue);
  }

  private async lookupPayload(payload: string): Promise<void> {
    if (this.resolvingPayload || this.lookupLoading || payload === this.scannedPayload) return;
    this.resolvingPayload = true;
    this.scannedPayload = payload;
    this.message = '';
    this.success = false;
    const identifier = parseScannedIdentifier(payload);
    if (!identifier) {
      this.stopCamera();
      this.message = 'This QR code is not a supported VeriTrace QR, product URL or product identifier.';
      this.resolvingPayload = false;
      return;
    }
    this.stopCamera();
    this.lookupLoading = true;
    const version = ++this.lookupVersion;
    const source: Observable<PublicProduct | ManagerProductDetails> = identifier.kind === 'public'
      ? this.publicApi.getProduct(identifier.id)
      : this.managerApi.getProduct(identifier.id);
    source.subscribe({
      next: (product) => {
        if (this.destroyed || version !== this.lookupVersion) return;
        if (identifier.kind === 'public') {
          this.publicProduct = product as PublicProduct;
          const imageUrl = this.publicProduct.imageUrl;
          if (imageUrl) {
            this.publicApi.getImage(identifier.id).subscribe({
              next: (blob) => {
                if (this.destroyed || version !== this.lookupVersion) return;
                this.publicImageUrl = URL.createObjectURL(blob);
              },
              error: () => { this.message = 'Product details loaded, but the public product image is unavailable.'; },
            });
          }
        } else {
          this.managerProduct = product as ManagerProductDetails;
        }
        this.message = 'QR scanned. Product details loaded from VeriTrace.';
        this.success = true;
        this.lookupLoading = false;
        this.resolvingPayload = false;
      },
      error: (error: unknown) => {
        if (this.destroyed || version !== this.lookupVersion) return;
        const status = (error as { status?: number }).status;
        this.message = status === 404
          ? 'No product was found for this QR code or identifier. It may be invalid, inactive or unavailable to your account.'
          : verifierErrorMessage(error, 'Could not retrieve product details. Check your connection and try again.');
        this.success = false;
        this.lookupLoading = false;
        this.resolvingPayload = false;
      },
    });
  }

  private clearResult(): void {
    this.lookupVersion++;
    this.publicProduct = null;
    this.managerProduct = null;
    if (this.publicImageUrl) URL.revokeObjectURL(this.publicImageUrl);
    this.publicImageUrl = '';
    this.scannedPayload = '';
    this.message = '';
    this.success = false;
    this.lookupLoading = false;
    this.resolvingPayload = false;
  }

  private cameraError(error: unknown): string {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'Camera permission was denied or blocked. Allow camera access for localhost in Chrome site settings, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera was found on this device. Upload a QR image or enter a product ID manually.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'The camera is unavailable or already in use. Close other camera applications and try again.';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'No available camera matches the requested settings. Upload a QR image or enter a product ID manually.';
    }
    return 'The camera could not be started. Check browser permissions or enter a product ID manually.';
  }

  private revokeImageUrl(): void {
    if (this.imageObjectUrl) {
      URL.revokeObjectURL(this.imageObjectUrl);
      this.imageObjectUrl = '';
    }
  }
}
