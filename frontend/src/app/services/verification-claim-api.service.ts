import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  VerificationClaimDetails,
  VerificationClaimStatus,
  VerificationClaimSummary,
} from '../models/verification-claim.model';

const apiBaseUrl = environment.apiBaseUrl;

@Injectable({ providedIn: 'root' })
export class VerificationClaimApiService {
  private readonly http = inject(HttpClient);

  submitProduct(productId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/supplier/products/${encodeURIComponent(productId)}/verification-claims`,
      {},
    );
  }

  getSupplierClaims(): Observable<VerificationClaimSummary[]> {
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/supplier/verification-claims`);
  }

  resubmit(claimId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/supplier/verification-claims/${encodeURIComponent(claimId)}/resubmit`,
      {},
    );
  }

  getAdminClaims(status?: VerificationClaimStatus): Observable<VerificationClaimSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/admin/verification-claims`, { params });
  }

  getAdminClaim(claimId: string): Observable<VerificationClaimDetails> {
    return this.http.get<VerificationClaimDetails>(
      `${apiBaseUrl}/admin/verification-claims/${encodeURIComponent(claimId)}`,
    );
  }

  getAssignedClaims(status?: VerificationClaimStatus): Observable<VerificationClaimSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/verifier/claims`, { params });
  }

  getAssignedClaim(claimId: string): Observable<VerificationClaimDetails> {
    return this.http.get<VerificationClaimDetails>(
      `${apiBaseUrl}/verifier/claims/${encodeURIComponent(claimId)}`,
    );
  }

  startReview(claimId: string): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/verifier/claims/${encodeURIComponent(claimId)}/start`,
      {},
    );
  }

  decide(
    claimId: string,
    decision: 'VERIFIED' | 'REJECTED',
    comments: string,
    rejectionReason?: string,
  ): Observable<{ message: string; claim: VerificationClaimDetails }> {
    return this.http.post<{ message: string; claim: VerificationClaimDetails }>(
      `${apiBaseUrl}/verifier/claims/${encodeURIComponent(claimId)}/decision`,
      { decision, comments, ...(rejectionReason ? { rejectionReason } : {}) },
    );
  }

  downloadAssignedEvidence(claimId: string, documentId: string): Observable<Blob> {
    return this.http.get(
      `${apiBaseUrl}/verifier/claims/${encodeURIComponent(claimId)}/documents/${encodeURIComponent(documentId)}`,
      { responseType: 'blob' },
    );
  }
}
