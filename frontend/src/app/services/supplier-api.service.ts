import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CarbonAssessment } from '../models/carbon.model';
import { VerificationClaimDetails, VerificationClaimSummary } from '../models/verification-claim.model';
import {
  CompanyProfile,
  SupplierClaimInput,
  SupplierDashboard,
  SupplierProduct,
  SupplierProductDetails,
  SupplierDocument,
  SupplierProductInput,
} from '../models/supplier.model';

const apiBaseUrl = `${environment.apiBaseUrl}/supplier`;

@Injectable({ providedIn: 'root' })
export class SupplierApiService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<SupplierDashboard> {
    return this.http.get<SupplierDashboard>(`${apiBaseUrl}/dashboard`);
  }

  submitForVerification(productId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/verification-claims`,
      {},
    );
  }

  getVerificationClaims(): Observable<VerificationClaimSummary[]> {
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/verification-claims`);
  }

  resubmitVerificationClaim(claimId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/verification-claims/${encodeURIComponent(claimId)}/resubmit`,
      {},
    );
  }

  getProfile(): Observable<{ profile: CompanyProfile | null }> {
    return this.http.get<{ profile: CompanyProfile | null }>(`${apiBaseUrl}/profile`);
  }

  saveProfile(profile: CompanyProfile): Observable<{ message: string; profile: CompanyProfile }> {
    return this.http.put<{ message: string; profile: CompanyProfile }>(
      `${apiBaseUrl}/profile`,
      profile,
    );
  }

  getProducts(): Observable<SupplierProduct[]> {
    return this.http.get<SupplierProduct[]>(`${apiBaseUrl}/products`);
  }

  getProduct(productId: string): Observable<SupplierProductDetails> {
    return this.http.get<SupplierProductDetails>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}`,
    );
  }

  createProduct(product: SupplierProductInput): Observable<SupplierProduct> {
    return this.http.post<SupplierProduct>(`${apiBaseUrl}/products`, product);
  }

  updateProduct(
    productId: string,
    product: Partial<SupplierProduct>,
  ): Observable<SupplierProduct> {
    return this.http.put<SupplierProduct>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}`,
      product,
    );
  }

  deleteProduct(productId: string): Observable<void> {
    return this.http.delete<void>(`${apiBaseUrl}/products/${encodeURIComponent(productId)}`);
  }

  submitProduct(productId: string): Observable<{
    message: string;
    product: { id: string; status: SupplierProduct['status']; submittedAt?: string };
    carbonAssessment: {
      id: string;
      productId: string;
      review: CarbonAssessment['review'];
    };
  }> {
    return this.http.post<{
      message: string;
      product: { id: string; status: SupplierProduct['status']; submittedAt?: string };
      carbonAssessment: {
        id: string;
        productId: string;
        review: CarbonAssessment['review'];
      };
    }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/submit`,
      {},
    );
  }

  addClaim(productId: string, input: SupplierClaimInput) {
    return this.http.post<{ claim: SupplierProductDetails['claims'][number] }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/claims`,
      input,
    );
  }

  updateClaim(productId: string, claimId: string, input: Partial<SupplierClaimInput>) {
    return this.http.put<{ claim: SupplierProductDetails['claims'][number] }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/claims/${encodeURIComponent(claimId)}`,
      input,
    );
  }

  deleteClaim(productId: string, claimId: string): Observable<void> {
    return this.http.delete<void>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/claims/${encodeURIComponent(claimId)}`,
    );
  }

  uploadDocument(
    productId: string,
    file: File,
    category: string,
    kind: 'EVIDENCE' | 'PRODUCT_IMAGE',
    claimId?: string,
    evidenceContext?: {
      assessmentId?: string;
      activitySection: string;
      activityKey?: string;
      activityIndex?: number;
    },
  ): Observable<{ document: SupplierDocument }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    formData.append('kind', kind);
    if (claimId) formData.append('claimId', claimId);
    if (evidenceContext?.assessmentId) formData.append('carbonAssessmentId', evidenceContext.assessmentId);
    if (evidenceContext?.activitySection) formData.append('activitySection', evidenceContext.activitySection);
    if (evidenceContext?.activityKey) formData.append('activityKey', evidenceContext.activityKey);
    if (evidenceContext?.activityIndex !== undefined) formData.append('activityIndex', String(evidenceContext.activityIndex));
    return this.http.post<{ document: SupplierDocument }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/documents`,
      formData,
    );
  }

  getDocuments(productId: string): Observable<SupplierDocument[]> {
    return this.http.get<SupplierDocument[]>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/documents`,
    );
  }

  downloadDocument(documentId: string): Observable<Blob> {
    return this.http.get(`${apiBaseUrl}/documents/${encodeURIComponent(documentId)}`, {
      responseType: 'blob',
    });
  }

  downloadProductQr(productId: string): Observable<Blob> {
    return this.http.get(`${environment.apiBaseUrl}/qr/products/${encodeURIComponent(productId)}/image`, {
      responseType: 'blob',
    });
  }

  deleteDocument(productId: string, documentId: string): Observable<void> {
    return this.http.delete<void>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/documents/${encodeURIComponent(documentId)}`,
    );
  }
}
