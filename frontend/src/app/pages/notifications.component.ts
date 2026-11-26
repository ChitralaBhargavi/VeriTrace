import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { NotificationApiService } from '../services/notification-api.service';
import { UserNotification } from '../models/verification-claim.model';

@Component({
  selector: 'app-notifications',
  imports: [DatePipe],
  template: `
    <section class="supplier-page">
      <header class="supplier-heading"><div><span class="supplier-eyebrow">UPDATES</span><h1>Notifications</h1><p>Notifications for your account are saved and restored when you sign in again.</p></div></header>
      @if (error) { <div class="supplier-alert" role="alert">{{ error }}</div> }
      <section class="supplier-panel">
        @if (loading) { <div class="supplier-empty">Loading notifications…</div> }
        @else if (notifications.length === 0) { <div class="supplier-empty">You have no notifications.</div> }
        @else {
          @for (item of notifications; track item.id) {
            <article class="supplier-claim" [class.notification-unread]="!item.readAt">
              <div class="supplier-section-heading"><h2>{{ item.title }}</h2><span class="supplier-muted">{{ item.createdAt | date:'medium' }}</span></div>
              <p>{{ item.message }}</p>
              @if (item.verificationClaimId) { <button class="supplier-button secondary" type="button" (click)="open(item)">{{ actionLabel }}</button> }
              @if (!item.readAt) { <button class="supplier-button secondary" type="button" (click)="markRead(item)">Mark as read</button> }
            </article>
          }
        }
      </section>
    </section>
  `,
  styles: [`.notification-unread { border-left: 3px solid #27845b; }`],
})
export class NotificationsComponent implements OnInit {
  private readonly api = inject(NotificationApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected notifications: UserNotification[] = [];
  protected loading = true;
  protected error = '';
  protected get actionLabel(): string {
    return this.auth.currentUser()?.role === 'THIRD_PARTY_VERIFIER' ? 'Open Assigned Claim' : 'Open related claim';
  }

  ngOnInit(): void {
    this.load();
  }

  protected open(item: UserNotification): void {
    const role = this.auth.currentUser()?.role;
    const path = role === 'ORGANIZATION_ADMIN'
      ? '/admin/verification-requests'
      : role === 'THIRD_PARTY_VERIFIER'
        ? '/verifier/claims'
        : '/supplier/verification-claims';
    const navigation = item.verificationClaimId
      ? this.router.navigate([path], { queryParams: { claimId: item.verificationClaimId } })
      : this.router.navigateByUrl(path);
    void navigation.then((navigated) => {
      if (!navigated) this.error = 'Could not open the related claim. Please use the dashboard to find it.';
    });
    if (!item.readAt) {
      this.api.markRead(item.id).subscribe({
        next: () => {
          this.notifications = this.notifications.map((notification) =>
            notification.id === item.id ? { ...notification, readAt: new Date().toISOString() } : notification,
          );
        },
        error: () => { this.error = 'The claim was opened, but this notification could not be marked as read.'; },
      });
    }
  }

  protected markRead(item: UserNotification): void {
    this.api.markRead(item.id).subscribe({
      next: () => {
        this.notifications = this.notifications.map((notification) =>
          notification.id === item.id ? { ...notification, readAt: new Date().toISOString() } : notification,
        );
      },
      error: () => { this.error = 'Could not update this notification. Please try again.'; },
    });
  }

  private load(): void {
    this.api.getNotifications().subscribe({
      next: (result) => { this.notifications = result.notifications; this.loading = false; },
      error: () => { this.error = 'Could not load notifications. Please try again.'; this.loading = false; },
    });
  }
}
