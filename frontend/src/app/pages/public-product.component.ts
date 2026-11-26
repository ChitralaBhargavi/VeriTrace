import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PublicProduct } from '../models/public-product.model';
import { PublicProductApiService } from '../services/public-product-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-public-product',
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <main class="public-product-shell">
      <header class="public-product-brand"><a routerLink="/"><span>V</span> VeriTrace</a><small>PUBLIC PRODUCT VERIFICATION</small></header>
      @if (loading) { <div class="verifier-empty" role="status">Checking current product verification…</div> }
      @else if (error) {
        <section class="public-product-error" role="alert"><span class="verifier-eyebrow">VERIFICATION UNAVAILABLE</span><h1>This QR code cannot be verified</h1><p>{{ error }}</p><a routerLink="/">Return to VeriTrace</a></section>
      } @else if (product) {
        @if (error) { <div class="verifier-alert" role="status">{{ error }}</div> }
        <article class="public-product-card">
          @if (isPrototype) { <div class="verifier-banner prototype-banner"><strong>DEMO / PROTOTYPE DATA</strong> This fictional record and its verification decision are simulated for demonstration only. They are not real-world evidence or independent certification.</div> }
          <div class="public-product-verified"><span class="public-product-check">✓</span><div><strong>{{ isPrototype ? 'Prototype demo record' : 'Independently verified' }}</strong><small>Current status: ACCEPTED · {{ isPrototype ? 'Simulated demonstration decision' : 'Verified' }} {{ product.verifiedAt | date:'longDate' }}</small></div></div>
          @if (imageUrl) { <img class="public-product-image" [src]="imageUrl" [alt]="product.name"> }
          <header><span class="verifier-eyebrow">PRODUCT TRACEABILITY RECORD</span><h1>{{ product.name }}</h1><p>{{ product.category }} · {{ product.supplier }}</p></header>
          <section><h2>About this product</h2><p>{{ product.description }}</p><div class="verifier-info-grid">
            <div class="verifier-info"><span>Supplier/company</span><strong>{{ product.supplier }}</strong></div><div class="verifier-info"><span>Category</span><strong>{{ product.category }}</strong></div>
            <div class="verifier-info"><span>Raw materials</span><strong>{{ product.materials.length ? product.materials.join(', ') : 'Not recorded' }}</strong></div><div class="verifier-info"><span>Manufacturing location</span><strong>{{ product.manufacturingLocation || 'Not recorded' }}</strong></div>
            <div class="verifier-info verifier-full"><span>Manufacturing details</span><strong>{{ product.manufacturingProcess || product.productionDetails || 'Not recorded' }}</strong></div>
          </div></section>
          <section><h2>{{ isPrototype ? 'Demonstration sustainability claims' : 'Verified sustainability claims' }}</h2>
            @if (product.claims.length) { @for (claim of product.claims; track claim.title) {
              <article class="verifier-claim"><div class="verifier-heading"><h3>{{ claim.title }}</h3><span class="verifier-status" data-status="ACCEPTED">{{ isPrototype ? 'SIMULATED' : 'VERIFIED' }}</span></div><div class="verifier-claim-meta"><span>{{ claim.category }}</span></div><p>{{ claim.description }}</p></article>
            } } @else { <div class="verifier-empty">No accepted sustainability claims are publicly listed.</div> }
          </section>
          <section><h2>Verification</h2><div class="verifier-info-grid"><div class="verifier-info"><span>Overall result</span><strong>ACCEPTED</strong></div><div class="verifier-info"><span>Verification date</span><strong>{{ product.verifiedAt | date:'medium' }}</strong></div><div class="verifier-info verifier-full"><span>Verifier summary</span><strong>{{ product.verifierSummary || 'No verifier remarks are published.' }}</strong></div></div></section>
          <footer>{{ product.verificationStatement }}</footer>
        </article>
      }
    </main>
  `,
  styleUrl: './public-product.component.scss',
})
export class PublicProductComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(PublicProductApiService);
  protected product: PublicProduct | null = null;
  protected loading = true;
  protected error = '';
  protected imageUrl = '';
  protected get isPrototype(): boolean {
    return this.product?.name.startsWith('[DEMO]') ?? false;
  }

  ngOnInit(): void {
    const publicId = this.route.snapshot.paramMap.get('publicId') ?? '';
    this.api.getProduct(publicId).subscribe({
      next: (product) => {
        this.product = product;
        this.loading = false;
        if (product.imageUrl) {
          this.api.getImage(publicId).subscribe({
            next: (blob) => { this.imageUrl = URL.createObjectURL(blob); },
            error: () => { this.error = 'The public product image is currently unavailable.'; },
          });
        }
      },
      error: (error: unknown) => {
        this.error = verifierErrorMessage(error, 'This product is no longer eligible for public verification.');
        this.loading = false;
      },
    });
  }

  ngOnDestroy(): void {
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
  }
}
