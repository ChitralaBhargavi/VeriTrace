import { Component, OnInit, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { SupplierApiService } from '../services/supplier-api.service';
import { SupplierDocument } from '../models/supplier.model';
import { supplierErrorMessage } from './supplier-page-utils';

@Component({
  selector: 'app-supplier-documents',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">DOCUMENT LIBRARY</span><h1>Product documents</h1><p>Privately stored supporting evidence and product images attached to your product records.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      <section class="supplier-panel">
        @if (loading) { <div class="supplier-empty">Loading your documents…</div> }
        @else if (documents.length === 0) { <div class="supplier-empty">No documents uploaded yet. Upload evidence from a product detail page.</div> }
        @else { <div class="supplier-table-wrap"><table class="supplier-table"><thead><tr><th>Document</th><th>Product</th><th>Category</th><th>Kind</th><th>Size</th><th>Uploaded</th><th></th></tr></thead><tbody>
          @for (document of documents; track document.id) { <tr><td>{{ document.fileName }}</td><td><a [routerLink]="['/supplier/products', document.productId]">{{ document.productName }}</a></td><td>{{ document.category }}</td><td>{{ document.kind }}</td><td>{{ (document.size / 1024).toFixed(0) }} KB</td><td>{{ document.createdAt | date:'mediumDate' }}</td><td><button class="supplier-button secondary" type="button" (click)="download(document)">Download</button></td></tr> }
        </tbody></table></div> }
      </section>
    </section>
  `,
  styleUrl: './supplier-documents.component.scss',
})
export class SupplierDocumentsComponent implements OnInit {
  private readonly supplierApi = inject(SupplierApiService);
  protected loading = true;
  protected error = '';
  protected documents: Array<SupplierDocument & { productId: string; productName: string }> = [];

  ngOnInit(): void {
    this.supplierApi.getProducts().subscribe({
      next: (products) => {
        if (products.length === 0) { this.loading = false; return; }
        forkJoin(products.map((product) =>
          this.supplierApi.getDocuments(product.id),
        )).subscribe({
          next: (documentsByProduct) => {
            this.documents = documentsByProduct.flatMap((items, index) =>
              items.map((item) => ({
                ...item,
                productId: products[index].id,
                productName: products[index].name,
              })),
            );
            this.loading = false;
          },
          error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load product documents.'); this.loading = false; },
        });
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not load products.'); this.loading = false; },
    });
  }

  protected download(document: SupplierDocument): void {
    this.supplierApi.downloadDocument(document.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download = document.fileName;
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: (error: unknown) => { this.error = supplierErrorMessage(error, 'Could not download document.'); },
    });
  }
}
