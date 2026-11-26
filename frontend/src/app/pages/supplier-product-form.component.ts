import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SupplierApiService } from '../services/supplier-api.service';
import { SupplierProductInput } from '../models/supplier.model';
import { supplierErrorMessage } from './supplier-page-utils';

@Component({
  selector: 'app-supplier-product-form',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">PRODUCT MANAGEMENT</span><h1>{{ productId ? 'Edit product draft' : 'Add a new product' }}</h1><p>Enter product, manufacturing and raw-material details. Submission requires sustainability claims and any requested supporting evidence.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (loading) { <div class="supplier-empty">Loading product…</div> } @else {
        <section class="supplier-form-panel">
          <form [formGroup]="form" (ngSubmit)="save()">
            <div class="supplier-form">
              <div class="supplier-field"><label for="name">Product name *</label><input id="name" formControlName="name" maxlength="160"></div>
              <div class="supplier-field"><label for="category">Category *</label><input id="category" formControlName="category" maxlength="100" placeholder="e.g. Apparel"></div>
              <div class="supplier-field"><label for="productCode">SKU / product code</label><input id="productCode" formControlName="productCode" maxlength="80"></div>
              <div class="supplier-field"><label for="brandName">Brand name</label><input id="brandName" formControlName="brandName" maxlength="120"></div>
              <div class="supplier-field"><label for="manufacturingLocation">Manufacturing location</label><input id="manufacturingLocation" formControlName="manufacturingLocation" maxlength="200"></div>
              <div class="supplier-field full"><label for="description">Product description *</label><textarea id="description" formControlName="description" maxlength="3000"></textarea></div>
              <div class="supplier-field full"><label for="materials">Raw materials used</label><textarea id="materials" formControlName="materials" placeholder="Separate materials with commas"></textarea></div>
              <div class="supplier-field full"><label for="specifications">Product specifications</label><textarea id="specifications" formControlName="specifications"></textarea></div>
              <div class="supplier-field full"><label for="manufacturingProcess">Manufacturing process</label><textarea id="manufacturingProcess" formControlName="manufacturingProcess"></textarea></div>
              <div class="supplier-field full"><label for="productionDetails">Production details</label><textarea id="productionDetails" formControlName="productionDetails"></textarea></div>
              <div class="supplier-field full">
                <label for="productImage">Product image (optional, JPG/PNG, max 5 MB)</label>
                <input id="productImage" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" (change)="chooseImage($event)">
                <small>{{ imageFile?.name || 'Images are stored privately and accessible only to your account.' }}</small>
                <div class="supplier-actions" style="margin-top:10px">
                  @if (!cameraOpen) { <button class="supplier-button secondary" type="button" [disabled]="saving" (click)="openCamera()">Open camera</button> }
                  @else {
                    @if (cameraStarting) { <button class="supplier-button" type="button" disabled>Opening camera…</button> }
                    @else {
                      <button class="supplier-button" type="button" (click)="capturePhoto()">Capture photo</button>
                      @if (capturedImageUrl) { <button class="supplier-button secondary" type="button" (click)="retakePhoto()">Retake</button> }
                    }
                    <button class="supplier-button secondary" type="button" (click)="closeCamera()">Close camera</button>
                  }
                </div>
                <video #cameraPreview autoplay muted playsinline [hidden]="!cameraOpen || !!capturedImageUrl" aria-label="Live product photo camera preview" style="display:block;width:min(100%,560px);margin-top:12px;border-radius:12px;background:#111"></video>
                @if (capturedImageUrl) { <img [src]="capturedImageUrl" alt="Captured product image preview" style="display:block;width:min(100%,560px);margin-top:12px;border-radius:12px"> }
              </div>
            </div>
            <div class="supplier-actions" style="margin-top:16px"><button class="supplier-button" type="submit" [disabled]="saving">{{ saving ? 'Saving…' : (productId ? 'Save changes' : 'Create draft') }}</button><a class="supplier-button secondary" [routerLink]="productId ? ['/supplier/products', productId] : ['/supplier/products']">Cancel</a></div>
          </form>
        </section>
      }
    </section>
  `,
  styleUrl: './supplier-product-form.component.scss',
})
export class SupplierProductFormComponent implements OnInit, OnDestroy {
  @ViewChild('cameraPreview') private cameraPreview?: ElementRef<HTMLVideoElement>;
  private readonly formBuilder = inject(FormBuilder);
  private readonly supplierApi = inject(SupplierApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected productId = this.route.snapshot.paramMap.get('productId');
  protected loading = Boolean(this.productId);
  protected saving = false;
  protected error = '';
  protected imageFile: File | null = null;
  protected cameraOpen = false;
  protected cameraStarting = false;
  protected capturedImageUrl = '';
  private cameraStream: MediaStream | null = null;
  protected readonly form = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    description: ['', [Validators.required, Validators.maxLength(3000)]],
    category: ['', [Validators.required, Validators.maxLength(100)]],
    productCode: ['', Validators.maxLength(80)],
    brandName: ['', Validators.maxLength(120)],
    specifications: ['', Validators.maxLength(3000)],
    manufacturingLocation: ['', Validators.maxLength(200)],
    materials: [''],
    manufacturingProcess: ['', Validators.maxLength(3000)],
    productionDetails: ['', Validators.maxLength(3000)],
  });

  ngOnInit(): void {
    if (!this.productId) return;
    this.supplierApi.getProduct(this.productId).subscribe({
      next: (product) => {
        if (product.status !== 'DRAFT' && product.status !== 'REVISION_REQUIRED') {
          this.error = 'This product is no longer editable. Submitted products remain locked during review.';
          this.loading = false;
          return;
        }
        this.form.patchValue({ ...product, materials: product.materials.join(', ') });
        this.loading = false;
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load product details.'); this.loading = false; },
    });
  }

  protected chooseImage(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (file && file.size > 5 * 1024 * 1024) {
      this.error = 'Product image must be 5 MB or smaller.';
      this.imageFile = null;
      (event.target as HTMLInputElement).value = '';
      return;
    }
    if (file && !['image/jpeg', 'image/png'].includes(file.type)) {
      this.error = 'Product image must be a JPG or PNG file.';
      this.imageFile = null;
      (event.target as HTMLInputElement).value = '';
      return;
    }
    this.error = '';
    this.imageFile = file;
    this.revokeCapturedImageUrl();
    this.capturedImageUrl = file ? URL.createObjectURL(file) : '';
  }

  protected async openCamera(): Promise<void> {
    if (this.cameraOpen) return;
    this.error = '';
    if (!navigator.mediaDevices?.getUserMedia) {
      this.error = window.isSecureContext
        ? 'Camera access is not supported by this browser.'
        : 'Camera access requires HTTPS or localhost. Open VeriTrace at http://localhost:4200 or use image upload.';
      return;
    }
    this.cameraOpen = true;
    this.cameraStarting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (!this.cameraOpen) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.cameraStream = stream;
      const video = this.cameraPreview?.nativeElement;
      if (!video) throw new Error('Camera preview is unavailable.');
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      this.closeCamera();
      this.error = this.cameraError(error);
    } finally {
      this.cameraStarting = false;
    }
  }

  protected async capturePhoto(): Promise<void> {
    const video = this.cameraPreview?.nativeElement;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      this.error = 'The camera preview is not ready yet. Wait for the live image and try again.';
      return;
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      this.error = 'This browser could not capture the camera image. Please use image upload instead.';
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) {
      this.error = 'The camera photo could not be created. Please try again.';
      return;
    }
    if (blob.size > 5 * 1024 * 1024) {
      this.error = 'The captured photo is larger than 5 MB. Retake the photo or choose a smaller image.';
      return;
    }
    const fileName = `product-photo-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
    this.imageFile = new File([blob], fileName, { type: 'image/jpeg' });
    this.revokeCapturedImageUrl();
    this.capturedImageUrl = URL.createObjectURL(this.imageFile);
    this.error = '';
  }

  protected retakePhoto(): void {
    if (!this.cameraStream) return;
    this.revokeCapturedImageUrl();
    this.capturedImageUrl = '';
    this.imageFile = null;
    this.error = '';
  }

  protected closeCamera(): void {
    this.cameraOpen = false;
    this.cameraStarting = false;
    this.cameraStream?.getTracks().forEach((track) => track.stop());
    this.cameraStream = null;
    const video = this.cameraPreview?.nativeElement;
    if (video) video.srcObject = null;
  }

  ngOnDestroy(): void {
    this.closeCamera();
    this.revokeCapturedImageUrl();
  }

  private cameraError(error: unknown): string {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'Camera permission was denied or blocked. Allow camera access for this site in Chrome settings, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera was found on this device. Choose an image file instead.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'The camera is unavailable or already in use. Close other camera applications and try again.';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'No camera matches the requested settings. Choose an image file instead.';
    }
    return 'The camera could not be started. Check browser permissions and try again.';
  }

  private revokeCapturedImageUrl(): void {
    if (this.capturedImageUrl) URL.revokeObjectURL(this.capturedImageUrl);
  }

  protected save(): void {
    this.error = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error = 'Product name, description and category are required.';
      return;
    }
    const values = this.form.getRawValue();
    const input: SupplierProductInput = {
      name: values.name.trim(),
      description: values.description.trim(),
      category: values.category.trim(),
      productCode: values.productCode.trim(),
      brandName: values.brandName.trim(),
      specifications: values.specifications.trim(),
      manufacturingLocation: values.manufacturingLocation.trim(),
      materials: values.materials.split(',').map((item) => item.trim()).filter(Boolean),
      manufacturingProcess: values.manufacturingProcess.trim(),
      productionDetails: values.productionDetails.trim(),
    };
    this.saving = true;
    const request = this.productId
      ? this.supplierApi.updateProduct(this.productId, input)
      : this.supplierApi.createProduct(input);
    request.subscribe({
      next: (product) => this.uploadImageOrFinish(product.id),
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not save product.'); this.saving = false; },
    });
  }

  private uploadImageOrFinish(productId: string): void {
    if (!this.imageFile) {
      void this.router.navigate(['/supplier/products', productId]);
      return;
    }
    this.supplierApi.uploadDocument(productId, this.imageFile, 'Product image', 'PRODUCT_IMAGE').subscribe({
      next: () => { void this.router.navigate(['/supplier/products', productId]); },
      error: (error: unknown) => { this.error = `Product was saved, but its image could not be uploaded. ${supplierErrorMessage(error, 'Please try again.')}`; this.saving = false; },
    });
  }
}
