import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PublicProduct } from '../models/public-product.model';

const apiBaseUrl = `${environment.apiBaseUrl}/public`;

@Injectable({ providedIn: 'root' })
export class PublicProductApiService {
  private readonly http = inject(HttpClient);

  getProduct(publicId: string): Observable<PublicProduct> {
    return this.http.get<PublicProduct>(`${apiBaseUrl}/products/${encodeURIComponent(publicId)}`);
  }

  getImage(publicId: string): Observable<Blob> {
    return this.http.get(`${apiBaseUrl}/products/${encodeURIComponent(publicId)}/image`, {
      responseType: 'blob',
    });
  }
}
