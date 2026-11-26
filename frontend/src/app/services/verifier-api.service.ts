import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ClaimVerificationDecision,
  ProductVerificationDecision,
  VerificationHistoryDetails,
  VerificationHistoryEntry,
  VerifierDashboard,
  VerifierProductDetails,
  VerifierProductSummary,
} from '../models/verifier.model';
import {
  VerificationClaimDetails,
  VerificationClaimStatus,
  VerificationClaimSummary,
} from '../models/verification-claim.model';

const apiBaseUrl = `${environment.apiBaseUrl}/verifier`;

@Injectable({ providedIn: 'root' })
export class VerifierApiService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<VerifierDashboard> {
    return this.http.get<VerifierDashboard>(`${apiBaseUrl}/dashboard`);
  }

  getAssignedClaims(status?: VerificationClaimStatus): Observable<VerificationClaimSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/claims`, { params });
  }

  getAssignedClaim(claimId: string): Observable<VerificationClaimDetails> {
    return this.http.get<VerificationClaimDetails>(`${apiBaseUrl}/claims/${encodeURIComponent(claimId)}`);
  }

  startAssignedClaim(claimId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/claims/${encodeURIComponent(claimId)}/start`,
      {},
    );
  }

  decideAssignedClaim(claimId: string, decision: 'VERIFIED' | 'REJECTED', comments: string, rejectionReason?: string) {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/claims/${encodeURIComponent(claimId)}/decision`,
      { decision, comments, ...(rejectionReason ? { rejectionReason } : {}) },
    );
  }

  downloadAssignedClaimEvidence(claimId: string, documentId: string): Observable<Blob> {
    return this.http.get(
      `${apiBaseUrl}/claims/${encodeURIComponent(claimId)}/documents/${encodeURIComponent(documentId)}`,
      { responseType: 'blob' },
    );
  }

  getProducts(status?: string): Observable<VerifierProductSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<VerifierProductSummary[]>(`${apiBaseUrl}/products`, { params });
  }

  getProduct(productId: string): Observable<VerifierProductDetails> {
    return this.http.get<VerifierProductDetails>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}`,
    );
  }

  startReview(productId: string) {
    return this.http.post<{ message: string; product: { id: string; status: string } }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/start-review`,
      {},
    );
  }

  decideClaim(
    productId: string,
    claimId: string,
    decision: ClaimVerificationDecision,
    remarks?: string,
  ) {
    return this.http.patch<{ message: string; claim: { id: string; status: string } }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/claims/${encodeURIComponent(claimId)}/decision`,
      { decision, ...(remarks ? { remarks } : {}) },
    );
  }

  decideProduct(
    productId: string,
    decision: ProductVerificationDecision,
    remarks?: string,
  ) {
    return this.http.post<{ message: string; product: { id: string; status: string } }>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}/decision`,
      { decision, ...(remarks ? { remarks } : {}) },
    );
  }

  getHistory(): Observable<VerificationHistoryEntry[]> {
    return this.http.get<VerificationHistoryEntry[]>(`${apiBaseUrl}/history`);
  }

  getHistoryRecord(recordId: string): Observable<VerificationHistoryDetails> {
    return this.http.get<VerificationHistoryDetails>(
      `${apiBaseUrl}/history/${encodeURIComponent(recordId)}`,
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
}
