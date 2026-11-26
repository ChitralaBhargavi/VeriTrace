import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ManagerDashboard,
  ManagerProductDetails,
  ManagerProductSummary,
} from '../models/manager.model';

const apiBaseUrl = `${environment.apiBaseUrl}/manager`;

@Injectable({ providedIn: 'root' })
export class ManagerApiService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<ManagerDashboard> {
    return this.http.get<ManagerDashboard>(`${apiBaseUrl}/dashboard`);
  }

  getProducts(status?: string): Observable<ManagerProductSummary[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<ManagerProductSummary[]>(`${apiBaseUrl}/products`, { params });
  }

  getProduct(productId: string): Observable<ManagerProductDetails> {
    return this.http.get<ManagerProductDetails>(
      `${apiBaseUrl}/products/${encodeURIComponent(productId)}`,
    );
  }

  getQrImage(productId: string): Observable<Blob> {
    return this.http.get(`${environment.apiBaseUrl}/qr/products/${encodeURIComponent(productId)}/image`, {
      responseType: 'blob',
    });
  }

  downloadDocument(documentId: string): Observable<Blob> {
    return this.http.get(`${apiBaseUrl}/documents/${encodeURIComponent(documentId)}`, {
      responseType: 'blob',
    });
  }
}
