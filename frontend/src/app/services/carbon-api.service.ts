import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CarbonAssessment, CarbonAssessmentInput } from '../models/carbon.model';

const apiBaseUrl = `${environment.apiBaseUrl}`;

@Injectable({ providedIn: 'root' })
export class CarbonApiService {
  private readonly http = inject(HttpClient);

  getSupplierAssessment(productId: string): Observable<{ assessment: CarbonAssessment | null; draft?: CarbonAssessmentInput | null }> {
    return this.http.get<{ assessment: CarbonAssessment | null; draft?: CarbonAssessmentInput | null }>(
      `${apiBaseUrl}/supplier/products/${encodeURIComponent(productId)}/carbon`,
    );
  }

  saveSupplierAssessment(productId: string, input: CarbonAssessmentInput, attach = false): Observable<{ assessment?: CarbonAssessment; draft?: CarbonAssessmentInput | null; message?: string }> {
    return this.http.put<{ assessment?: CarbonAssessment; draft?: CarbonAssessmentInput | null; message?: string }>(
      `${apiBaseUrl}/supplier/products/${encodeURIComponent(productId)}/carbon`,
      { ...input, saveMode: attach ? 'ATTACH' : 'DRAFT' },
    );
  }

  getVerifierAssessment(productId: string): Observable<{ assessment: CarbonAssessment | null }> {
    return this.http.get<{ assessment: CarbonAssessment | null }>(
      `${apiBaseUrl}/verifier/products/${encodeURIComponent(productId)}/carbon`,
    );
  }

  decideAssessment(productId: string, status: 'ACCEPTED' | 'REVISION_REQUIRED' | 'REJECTED', remarks: string) {
    return this.http.post<{ message: string; assessment: CarbonAssessment }>(
      `${apiBaseUrl}/verifier/products/${encodeURIComponent(productId)}/carbon/decision`,
      { status, remarks },
    );
  }

}
