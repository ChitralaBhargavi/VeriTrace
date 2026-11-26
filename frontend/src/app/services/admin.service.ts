import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AccountStatus, ApiUserRole } from '../models/auth.model';
import { environment } from '../../environments/environment';
import {
  AdminActivity,
  AdminDashboard,
  AdminProduct,
  AdminRegistration,
  AdminUser,
  RegistrationDetails,
} from '../models/admin.model';
import { VerificationClaimDetails, VerificationClaimStatus, VerificationClaimSummary } from '../models/verification-claim.model';

const apiBaseUrl = `${environment.apiBaseUrl}/admin`;

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<AdminDashboard> {
    return this.http.get<AdminDashboard>(`${apiBaseUrl}/dashboard`);
  }

  getUsers(filters: {
    search?: string;
    role?: ApiUserRole;
    accountStatus?: AccountStatus;
  } = {}): Observable<AdminUser[]> {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.role) params = params.set('role', filters.role);
    if (filters.accountStatus) params = params.set('accountStatus', filters.accountStatus);
    return this.http.get<AdminUser[]>(`${apiBaseUrl}/users`, { params });
  }

  getRegistrations(filters: {
    status?: 'PENDING' | 'APPROVED' | 'REJECTED';
    role?: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
    search?: string;
  } = {}): Observable<AdminRegistration[]> {
    let params = new HttpParams();
    if (filters.status) params = params.set('status', filters.status);
    if (filters.role) params = params.set('role', filters.role);
    if (filters.search) params = params.set('search', filters.search);
    return this.http.get<AdminRegistration[]>(`${apiBaseUrl}/registrations`, { params });
  }

  getRegistrationDetails(userId: string): Observable<RegistrationDetails> {
    return this.http.get<RegistrationDetails>(`${apiBaseUrl}/registrations/${encodeURIComponent(userId)}`);
  }

  downloadRegistrationDocument(userId: string, documentId: string): Observable<Blob> {
    return this.http.get(
      `${apiBaseUrl}/registrations/${encodeURIComponent(userId)}/documents/${encodeURIComponent(documentId)}`,
      { responseType: 'blob' },
    );
  }

  approveUser(userId: string, internalReviewNote?: string): Observable<{ message: string; user: AdminUser; emailStatus: string }> {
    return this.http.patch<{ message: string; user: AdminUser; emailStatus: string }>(
      `${apiBaseUrl}/users/${encodeURIComponent(userId)}/approve`,
      internalReviewNote ? { internalReviewNote } : {},
    );
  }

  rejectUser(userId: string, rejectionReason: string, internalReviewNote?: string): Observable<{ message: string; user: AdminUser; emailStatus: string }> {
    return this.http.patch<{ message: string; user: AdminUser; emailStatus: string }>(
      `${apiBaseUrl}/users/${encodeURIComponent(userId)}/reject`,
      { rejectionReason, ...(internalReviewNote ? { internalReviewNote } : {}) },
    );
  }

  setUserStatus(userId: string, accountStatus: 'APPROVED' | 'DISABLED') {
    return this.http.patch<{ message: string; user: AdminUser }>(
      `${apiBaseUrl}/users/${encodeURIComponent(userId)}/status`,
      { accountStatus },
    );
  }

  createManagedUser(input: {
    fullName: string;
    email: string;
    password: string;
    role: 'THIRD_PARTY_VERIFIER' | 'SUSTAINABILITY_MANAGER';
  }) {
    return this.http.post<{ message: string; user: AdminUser }>(`${apiBaseUrl}/users`, input);
  }

  getProducts(filters: { search?: string; status?: string } = {}): Observable<AdminProduct[]> {
    let params = new HttpParams();
    if (filters.search) params = params.set('search', filters.search);
    if (filters.status) params = params.set('status', filters.status);
    return this.http.get<AdminProduct[]>(`${apiBaseUrl}/products`, { params });
  }

  getActivity(): Observable<AdminActivity[]> {
    return this.http.get<AdminActivity[]>(`${apiBaseUrl}/activity`);
  }

  getVerificationClaims(status?: VerificationClaimStatus): Observable<VerificationClaimSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<VerificationClaimSummary[]>(`${apiBaseUrl}/verification-claims`, { params });
  }

  getVerificationClaim(claimId: string): Observable<VerificationClaimDetails> {
    return this.http.get<VerificationClaimDetails>(`${apiBaseUrl}/verification-claims/${encodeURIComponent(claimId)}`);
  }

  downloadClaimEvidence(claimId: string, documentId: string): Observable<Blob> {
    return this.http.get(
      `${apiBaseUrl}/verification-claims/${encodeURIComponent(claimId)}/documents/${encodeURIComponent(documentId)}`,
      { responseType: 'blob' },
    );
  }
}
