import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AnalyticsRole, RoleAnalytics } from '../models/analytics.model';

@Injectable({ providedIn: 'root' })
export class AnalyticsApiService {
  private readonly http = inject(HttpClient);

  get(role: AnalyticsRole): Observable<RoleAnalytics> {
    const rolePath: Record<AnalyticsRole, string> = {
      admin: 'admin',
      supplier: 'supplier',
      verifier: 'verifier',
      manager: 'manager',
    };
    return this.http.get<RoleAnalytics>(`${environment.apiBaseUrl}/${rolePath[role]}/analytics`);
  }
}
