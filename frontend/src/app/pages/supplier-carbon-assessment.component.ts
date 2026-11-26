import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap, tap } from 'rxjs';
import {
  CarbonActivityInput,
  CarbonAssessment,
  CarbonAssessmentInput,
  CarbonDocument,
  CarbonMaterialInput,
  CarbonTransportInput,
} from '../models/carbon.model';
import { SupplierDocument, SupplierProductDetails } from '../models/supplier.model';
import { CarbonApiService } from '../services/carbon-api.service';
import { SupplierApiService } from '../services/supplier-api.service';
import { supplierErrorMessage } from './supplier-page-utils';

type EvidenceSection = 'electricity' | 'fuel' | 'material' | 'transportation' | 'waste' | 'water';

function blankInput(): CarbonAssessmentInput {
  return {
    productionBatchId: '',
    reportingPeriodStart: '',
    reportingPeriodEnd: '',
    productionQuantity: undefined,
    productionUnit: '',
    batchSize: undefined,
    manufacturingLocation: '',
    electricity: { quantityKwh: undefined, source: undefined, renewablePercentage: undefined, evidenceDocumentIds: [] },
    fuels: [],
    materials: [],
    transportation: [],
    waste: {
      generatedQuantity: undefined,
      unit: '',
      recycledQuantity: undefined,
      landfilledQuantity: undefined,
      incineratedQuantity: undefined,
      otherDisposalQuantity: undefined,
      otherDisposalMethod: '',
      evidenceDocumentIds: [],
    },
    water: {
      quantity: undefined,
      unit: undefined,
      source: '',
      wastewaterTreatment: '',
      wastewaterQuantity: undefined,
      evidenceDocumentIds: [],
    },
  };
}

@Component({
  selector: 'app-supplier-carbon-assessment',
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <section class="supplier-page carbon-page">
      <header class="supplier-heading">
        <div><span class="supplier-eyebrow">PRODUCT ASSESSMENT</span><h1>{{ product?.name || 'Carbon assessment' }}</h1><p>Enter product production and activity information. No emissions are calculated from these entries.</p></div>
        <a class="supplier-button secondary" [routerLink]="['/supplier/products', productId]">← Product details</a>
      </header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      @if (evidenceError) { <div class="supplier-alert" role="alert">{{ evidenceError }}</div> }
      @if (success) { <div class="supplier-alert success" role="status">{{ success }}</div> }
      @if (loading) { <div class="supplier-empty" role="status">Loading product and saved assessment…</div> }
      @else {
        @if (!canEdit) { <div class="supplier-alert" role="note">This product is not editable in its current workflow status. The saved assessment is read-only.</div> }
        <form class="supplier-panel carbon-form" #assessmentForm="ngForm" (ngSubmit)="save(false)" novalidate>
          <fieldset [disabled]="!canEdit">
          <h2>A. Production details</h2>
          <div class="supplier-form">
            <div class="supplier-field"><label for="batchId">Production batch ID</label><input id="batchId" name="batchId" [(ngModel)]="draft.productionBatchId" maxlength="120"></div>
            <div class="supplier-field"><label for="manufacturingLocation">Manufacturing location</label><input id="manufacturingLocation" name="manufacturingLocation" [(ngModel)]="draft.manufacturingLocation" maxlength="200"></div>
            <div class="supplier-field"><label for="periodStart">Reporting period start</label><input id="periodStart" name="periodStart" type="date" [(ngModel)]="draft.reportingPeriodStart"></div>
            <div class="supplier-field"><label for="periodEnd">Reporting period end</label><input id="periodEnd" name="periodEnd" type="date" [(ngModel)]="draft.reportingPeriodEnd"></div>
            <div class="supplier-field"><label for="productionQuantity">Total production quantity</label><input id="productionQuantity" name="productionQuantity" type="number" min="0" step="any" [(ngModel)]="draft.productionQuantity"></div>
            <div class="supplier-field"><label for="productionUnit">Product unit</label><input id="productionUnit" name="productionUnit" [(ngModel)]="draft.productionUnit" maxlength="40" placeholder="piece, kg, litre"></div>
            <div class="supplier-field"><label for="batchSize">Production batch size</label><input id="batchSize" name="batchSize" type="number" min="0.0000001" step="any" [(ngModel)]="draft.batchSize"></div>
          </div>

          <h2>B. Electricity details</h2>
          <div class="supplier-form">
            <div class="supplier-field"><label for="electricityKwh">Electricity consumed (kWh)</label><input id="electricityKwh" name="electricityKwh" type="number" min="0" step="any" [(ngModel)]="draft.electricity.quantityKwh"></div>
            <div class="supplier-field"><label for="electricitySource">Electricity source</label><select id="electricitySource" name="electricitySource" [(ngModel)]="draft.electricity.source"><option [ngValue]="undefined">Not specified</option><option value="GRID">Grid</option><option value="RENEWABLE">Renewable</option><option value="MIXED">Mixed</option></select></div>
            <div class="supplier-field"><label for="renewablePercentage">Renewable share (%)</label><input id="renewablePercentage" name="renewablePercentage" type="number" min="0" max="100" [(ngModel)]="draft.electricity.renewablePercentage"></div>
            <div class="supplier-field"><label>Electricity bill / supporting document</label><input aria-label="Upload electricity evidence" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, draft.electricity.evidenceDocumentIds, 'electricity')"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: draft.electricity.evidenceDocumentIds }"></ng-container></div>
          </div>

          <div class="carbon-section-heading"><h2>C. Fuel details</h2><button type="button" class="supplier-button secondary" [disabled]="!canEdit" (click)="addFuel()">+ Add fuel</button></div>
          @for (fuel of draft.fuels; track $index; let i = $index) {
            <div class="carbon-repeat-row">
              <label>Fuel type<input [name]="'fuelKey' + i" [(ngModel)]="fuel.key" maxlength="120"></label>
              <label>Fuel quantity<input [name]="'fuelQuantity' + i" type="number" min="0" step="any" [(ngModel)]="fuel.quantity"></label>
              <label>Unit<input [name]="'fuelUnit' + i" [(ngModel)]="fuel.unit" maxlength="40"></label>
              <label>Supporting document<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, fuel.evidenceDocumentIds, 'fuel', fuel.key, i)"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: fuel.evidenceDocumentIds }"></ng-container></label>
              <button type="button" class="supplier-button danger" [disabled]="!canEdit" (click)="draft.fuels.splice(i, 1)">Remove</button>
            </div>
          }

          <div class="carbon-section-heading"><h2>D. Raw materials</h2><button type="button" class="supplier-button secondary" [disabled]="!canEdit" (click)="addMaterial()">+ Add material</button></div>
          @for (material of draft.materials; track $index; let i = $index) {
            <div class="carbon-repeat-row carbon-material-row">
              <label>Material name<input [name]="'materialKey' + i" [(ngModel)]="material.key" maxlength="120"></label>
              <label>Category<input [name]="'materialCategory' + i" [(ngModel)]="material.category" maxlength="120"></label>
              <label>Quantity<input [name]="'materialQuantity' + i" type="number" min="0" step="any" [(ngModel)]="material.quantity"></label>
              <label>Unit<input [name]="'materialUnit' + i" [(ngModel)]="material.unit" maxlength="40"></label>
              <label>Recycled content (%)<input [name]="'materialRecycled' + i" type="number" min="0" max="100" [(ngModel)]="material.recycledPercentage"></label>
              <label>Material supplier<input [name]="'materialSupplier' + i" [(ngModel)]="material.supplier" maxlength="160"></label>
              <label>Supporting document<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, material.evidenceDocumentIds, 'material', material.key, i)"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: material.evidenceDocumentIds }"></ng-container></label>
              <button type="button" class="supplier-button danger" [disabled]="!canEdit" (click)="draft.materials.splice(i, 1)">Remove</button>
            </div>
          }

          <div class="carbon-section-heading"><h2>E. Transportation</h2><button type="button" class="supplier-button secondary" [disabled]="!canEdit" (click)="addTransport()">+ Add transport</button></div>
          @for (transport of draft.transportation; track $index; let i = $index) {
            <div class="carbon-repeat-row carbon-material-row">
              <label>Origin<input [name]="'transportOrigin' + i" [(ngModel)]="transport.origin" maxlength="200"></label>
              <label>Destination<input [name]="'transportDestination' + i" [(ngModel)]="transport.destination" maxlength="200"></label>
              <label>Transport mode<select [name]="'transportMode' + i" [(ngModel)]="transport.mode"><option [ngValue]="undefined">Not specified</option><option value="ROAD">Road</option><option value="RAIL">Rail</option><option value="AIR">Air</option><option value="SEA">Sea</option></select></label>
              <label>Distance (km)<input [name]="'transportDistance' + i" type="number" min="0" step="any" [(ngModel)]="transport.distanceKm"></label>
              <label>Cargo quantity (tonnes)<input [name]="'transportCargo' + i" type="number" min="0" step="any" [(ngModel)]="transport.cargoTonnes"></label>
              <label>Number of trips<input [name]="'transportTrips' + i" type="number" min="0" step="1" [(ngModel)]="transport.trips"></label>
              <label>Supporting document<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, transport.evidenceDocumentIds, 'transportation', transport.mode, i)"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: transport.evidenceDocumentIds }"></ng-container></label>
              <button type="button" class="supplier-button danger" [disabled]="!canEdit" (click)="draft.transportation.splice(i, 1)">Remove</button>
            </div>
          }

          <h2>F. Waste details</h2>
          <div class="supplier-form">
            <div class="supplier-field"><label for="wasteGenerated">Total waste generated</label><input id="wasteGenerated" name="wasteGenerated" type="number" min="0" step="any" [(ngModel)]="draft.waste.generatedQuantity"></div>
            <div class="supplier-field"><label for="wasteUnit">Waste unit</label><input id="wasteUnit" name="wasteUnit" [(ngModel)]="draft.waste.unit" maxlength="40"></div>
            <div class="supplier-field"><label for="wasteRecycled">Recycled quantity</label><input id="wasteRecycled" name="wasteRecycled" type="number" min="0" step="any" [(ngModel)]="draft.waste.recycledQuantity"></div>
            <div class="supplier-field"><label for="wasteLandfilled">Landfilled quantity</label><input id="wasteLandfilled" name="wasteLandfilled" type="number" min="0" step="any" [(ngModel)]="draft.waste.landfilledQuantity"></div>
            <div class="supplier-field"><label for="wasteIncinerated">Incinerated quantity</label><input id="wasteIncinerated" name="wasteIncinerated" type="number" min="0" step="any" [(ngModel)]="draft.waste.incineratedQuantity"></div>
            <div class="supplier-field"><label for="wasteOther">Other disposal quantity</label><input id="wasteOther" name="wasteOther" type="number" min="0" step="any" [(ngModel)]="draft.waste.otherDisposalQuantity"></div>
            <div class="supplier-field"><label for="wasteMethod">Other disposal method</label><input id="wasteMethod" name="wasteMethod" [(ngModel)]="draft.waste.otherDisposalMethod" maxlength="120"></div>
            <div class="supplier-field"><label>Supporting document</label><input aria-label="Upload waste evidence" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, draft.waste.evidenceDocumentIds, 'waste')"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: draft.waste.evidenceDocumentIds }"></ng-container></div>
          </div>

          <h2>G. Water details</h2>
          <div class="supplier-form">
            <div class="supplier-field"><label for="waterQuantity">Water consumed</label><input id="waterQuantity" name="waterQuantity" type="number" min="0" step="any" [(ngModel)]="draft.water.quantity"></div>
            <div class="supplier-field"><label for="waterUnit">Water unit</label><select id="waterUnit" name="waterUnit" [(ngModel)]="draft.water.unit"><option [ngValue]="undefined">Not specified</option><option value="L">Litres</option><option value="m3">m³</option></select></div>
            <div class="supplier-field"><label for="waterSource">Water source</label><input id="waterSource" name="waterSource" [(ngModel)]="draft.water.source" maxlength="120"></div>
            <div class="supplier-field"><label for="wastewaterTreatment">Wastewater treatment method</label><input id="wastewaterTreatment" name="wastewaterTreatment" [(ngModel)]="draft.water.wastewaterTreatment" maxlength="200"></div>
            <div class="supplier-field"><label for="wastewaterQuantity">Wastewater quantity</label><input id="wastewaterQuantity" name="wastewaterQuantity" type="number" min="0" step="any" [(ngModel)]="draft.water.wastewaterQuantity"></div>
            <div class="supplier-field"><label>Supporting document</label><input aria-label="Upload water evidence" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" (change)="uploadEvidence($event, draft.water.evidenceDocumentIds, 'water')"><ng-container [ngTemplateOutlet]="evidenceList" [ngTemplateOutletContext]="{ $implicit: draft.water.evidenceDocumentIds }"></ng-container></div>
          </div>

          <ng-template #evidenceList let-documentIds>
            <div class="carbon-evidence-list">
              @for (document of evidenceDocuments; track document.id) {
                @if (documentIds.includes(document.id)) {
                  <article class="carbon-evidence-item">
                    <span><strong>{{ document.fileName }}</strong><small>{{ document.contentType }} · {{ document.size }} bytes · EVIDENCE UPLOADED</small></span>
                    <button type="button" class="supplier-button secondary" (click)="openEvidence(document)">View / download</button>
                    @if (canEdit) { <button type="button" class="supplier-button danger" (click)="removeEvidence(document, documentIds)">Remove</button> }
                  </article>
                }
              }
            </div>
          </ng-template>
          @if (uploadingEvidence.size) { <p class="carbon-loading" role="status">Uploading evidence…</p> }
          <div class="supplier-actions">
            <button class="supplier-button secondary" type="submit" [disabled]="!canEdit || saving || uploadingEvidence.size > 0">{{ saving ? 'Saving…' : 'Save Draft' }}</button>
            <button class="supplier-button" type="button" [disabled]="!canEdit || saving || uploadingEvidence.size > 0" (click)="save(true)">{{ saving ? 'Saving…' : 'Attach to Product' }}</button>
            <a class="supplier-button secondary" [routerLink]="['/supplier/products', productId]">Cancel</a>
          </div>
          </fieldset>
        </form>
      }
    </section>
  `,
  styleUrl: './supplier-carbon-assessment.component.scss',
})
export class SupplierCarbonAssessmentComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly supplierApi = inject(SupplierApiService);
  private readonly carbonApi = inject(CarbonApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected productId = '';
  protected product: SupplierProductDetails | null = null;
  protected assessment: CarbonAssessment | null = null;
  protected draft = blankInput();
  protected evidenceDocuments: CarbonDocument[] = [];
  protected readonly uploadingEvidence = new Set<string>();
  protected loading = true;
  protected saving = false;
  protected canEdit = false;
  protected error = '';
  protected evidenceError = '';
  protected success = '';
  private readonly previewUrls: string[] = [];

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map((params) => params.get('productId') ?? ''),
      distinctUntilChanged(),
      tap((productId) => this.reset(productId)),
      switchMap((productId) => {
        if (!productId) return EMPTY;
        return forkJoin({
          product: this.supplierApi.getProduct(productId),
          assessment: this.carbonApi.getSupplierAssessment(productId),
          documents: this.supplierApi.getDocuments(productId),
        }).pipe(catchError((error: unknown) => {
          this.error = supplierErrorMessage(error, 'Could not load product assessment data.');
          this.loading = false;
          return EMPTY;
        }));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ product, assessment, documents }) => {
      this.product = product;
      this.assessment = assessment.assessment;
      this.evidenceDocuments = this.mapEvidence(documents);
      this.draft = assessment.draft ??
        (assessment.assessment ? this.toInput(assessment.assessment) : this.fromProduct(product));
      this.canEdit = product.status === 'DRAFT' || product.status === 'REVISION_REQUIRED' ||
        (product.status === 'ACCEPTED' && assessment.assessment?.review.status === 'REVISION_REQUIRED');
      this.loading = false;
    });
  }

  protected addFuel(): void {
    this.draft.fuels.push({ key: '', quantity: undefined, unit: '', evidenceDocumentIds: [] });
  }

  protected addMaterial(): void {
    this.draft.materials.push({
      key: '', category: '', quantity: undefined, unit: '', recycledPercentage: undefined, supplier: '', evidenceDocumentIds: [],
    });
  }

  protected addTransport(): void {
    this.draft.transportation.push({
      origin: '', destination: '', evidenceDocumentIds: [],
    });
  }

  protected save(attach = false): void {
    this.error = '';
    this.success = '';
    if (!this.productId || !this.canEdit || this.saving) return;
    this.saving = true;
    const productId = this.productId;
    if (!attach) {
      this.carbonApi.saveSupplierAssessment(productId, this.draft, false).subscribe({
        next: ({ draft }) => {
          if (this.productId !== productId) return;
          this.draft = draft ?? this.draft;
          this.saving = false;
          this.success = 'Assessment draft saved. It has not been attached to the product yet.';
        },
        error: (error: unknown) => {
          if (this.productId !== productId) return;
          this.error = supplierErrorMessage(error, 'Could not save the carbon assessment draft.');
          this.saving = false;
        },
      });
      return;
    }

    this.carbonApi.saveSupplierAssessment(productId, this.draft, true).pipe(
      switchMap(({ assessment }) => {
        if (!assessment) throw new Error('The saved assessment was not returned by the server.');
        return forkJoin({
          assessment: of(assessment),
          product: this.supplierApi.getProduct(productId),
          persistedAssessment: this.carbonApi.getSupplierAssessment(productId),
        });
      }),
    ).subscribe({
      next: ({ assessment, product, persistedAssessment }) => {
        if (this.productId !== productId) return;
        if (!assessment.id ||
          product.carbonAssessmentId !== assessment.id ||
          persistedAssessment.assessment?.id !== assessment.id ||
          persistedAssessment.assessment.productId !== productId) {
          this.error = 'The assessment saved, but its product attachment could not be verified. Please retry.';
          this.saving = false;
          return;
        }
        this.assessment = assessment;
        this.product = product;
        this.draft = this.toInput(assessment);
        this.saving = false;
        this.success = 'Assessment saved and attached to this product.';
        void this.router.navigate(['/supplier/products', productId], {
          state: { carbonAssessmentAttached: true, carbonAssessmentId: assessment.id },
        });
      },
      error: (error: unknown) => {
        if (this.productId !== productId) return;
        this.error = supplierErrorMessage(error, 'Could not save the carbon assessment.');
        this.saving = false;
      },
    });
  }

  protected uploadEvidence(
    event: Event,
    ids: string[],
    section: EvidenceSection,
    activityKey?: string,
    activityIndex?: number,
  ): void {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.evidenceError = '';
    for (const file of files) {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (!['pdf', 'jpg', 'jpeg', 'png'].includes(extension ?? '') ||
        !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
        this.evidenceError = `${file.name}: unsupported file. Choose a PDF, JPG, JPEG or PNG.`;
        continue;
      }
      const productId = this.productId;
      const uploadKey = `${section}:${activityIndex ?? 'section'}:${file.name}`;
      this.uploadingEvidence.add(uploadKey);
      this.supplierApi.uploadDocument(
        productId,
        file,
        `Carbon ${section}`,
        'EVIDENCE',
        undefined,
        {
          ...(this.assessment?.id ? { assessmentId: this.assessment.id } : {}),
          activitySection: section,
          ...(activityKey ? { activityKey } : {}),
          ...(activityIndex !== undefined ? { activityIndex } : {}),
        },
      ).subscribe({
        next: ({ document }) => {
          this.uploadingEvidence.delete(uploadKey);
          if (this.productId !== productId) {
            this.supplierApi.deleteDocument(productId, document.id).subscribe();
            return;
          }
          if (!ids.includes(document.id)) ids.push(document.id);
          this.evidenceDocuments = [
            ...this.evidenceDocuments.filter((item) => item.id !== document.id),
            this.toCarbonDocument(document),
          ];
        },
        error: (error: unknown) => {
          this.uploadingEvidence.delete(uploadKey);
          this.evidenceError = `${file.name}: ${supplierErrorMessage(error, 'Upload failed.')}`;
        },
      });
    }
  }

  protected openEvidence(document: CarbonDocument): void {
    this.supplierApi.downloadDocument(document.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        if (blob.type.startsWith('image/')) {
          this.previewUrls.push(url);
          window.open(url, '_blank', 'noopener');
        } else {
          const anchor = window.document.createElement('a');
          anchor.href = url;
          anchor.download = document.fileName;
          anchor.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      },
      error: (error: unknown) => {
        this.evidenceError = supplierErrorMessage(error, 'Could not open the evidence file.');
      },
    });
  }

  protected removeEvidence(document: CarbonDocument, ids: string[]): void {
    this.supplierApi.deleteDocument(this.productId, document.id).subscribe({
      next: () => {
        const index = ids.indexOf(document.id);
        if (index >= 0) ids.splice(index, 1);
        this.evidenceDocuments = this.evidenceDocuments.filter((item) => item.id !== document.id);
      },
      error: (error: unknown) => {
        this.evidenceError = supplierErrorMessage(error, 'Could not remove the evidence file.');
      },
    });
  }

  private reset(productId: string): void {
    this.productId = productId;
    this.product = null;
    this.assessment = null;
    this.draft = blankInput();
    this.evidenceDocuments = [];
    this.loading = Boolean(productId);
    this.saving = false;
    this.canEdit = false;
    this.error = productId ? '' : 'A product identifier is required.';
    this.evidenceError = '';
    this.success = '';
  }

  private fromProduct(product: SupplierProductDetails): CarbonAssessmentInput {
    const input = blankInput();
    input.manufacturingLocation = product.manufacturingLocation ?? '';
    input.materials = product.materials.map((key) => ({
      key, category: '', quantity: 0, unit: '', recycledPercentage: 0, supplier: '', evidenceDocumentIds: [],
    }));
    return input;
  }

  private toInput(assessment: CarbonAssessment): CarbonAssessmentInput {
    return {
      productionBatchId: assessment.productionBatchId,
      reportingPeriodStart: assessment.reportingPeriodStart?.slice(0, 10) ?? '',
      reportingPeriodEnd: assessment.reportingPeriodEnd?.slice(0, 10) ?? '',
      productionQuantity: assessment.productionQuantity,
      productionUnit: assessment.productionUnit,
      batchSize: assessment.batchSize,
      manufacturingLocation: assessment.manufacturingLocation,
      electricity: { ...assessment.electricity, evidenceDocumentIds: [...assessment.electricity.evidenceDocumentIds] },
      fuels: assessment.fuels.map((item) => ({ ...item, evidenceDocumentIds: [...item.evidenceDocumentIds] })),
      materials: assessment.materials.map((item) => ({ ...item, evidenceDocumentIds: [...item.evidenceDocumentIds] })),
      transportation: assessment.transportation.map((item) => ({ ...item, evidenceDocumentIds: [...item.evidenceDocumentIds] })),
      waste: { ...assessment.waste, evidenceDocumentIds: [...assessment.waste.evidenceDocumentIds] },
      water: { ...assessment.water, evidenceDocumentIds: [...assessment.water.evidenceDocumentIds] },
    };
  }

  private mapEvidence(documents: SupplierDocument[]): CarbonDocument[] {
    return documents.filter((item) => item.kind === 'EVIDENCE').map((item) => this.toCarbonDocument(item));
  }

  private toCarbonDocument(document: SupplierDocument): CarbonDocument {
    return {
      id: document.id,
      fileName: document.fileName,
      category: document.category,
      kind: document.kind,
      contentType: document.contentType,
      size: document.size,
    };
  }
}
