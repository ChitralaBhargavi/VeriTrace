import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { UserNotification } from '../models/verification-claim.model';

@Injectable({ providedIn: 'root' })
export class NotificationApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/notifications`;

  getNotifications(): Observable<{ unreadCount: number; notifications: UserNotification[] }> {
    return this.http.get<{ unreadCount: number; notifications: UserNotification[] }>(this.apiUrl);
  }

  markRead(notificationId: string): Observable<void> {
    return this.http.patch<void>(`${this.apiUrl}/${encodeURIComponent(notificationId)}/read`, {});
  }
}
