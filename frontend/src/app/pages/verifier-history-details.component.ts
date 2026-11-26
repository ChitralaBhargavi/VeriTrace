import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { VerificationHistoryDetails } from '../models/verifier.model';
import { VerifierApiService } from '../services/verifier-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-verifier-history-details',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">IMMUTABLE VERIFICATION HISTORY</span><h1>Decision details</h1><p>Review the saved decision and its claim-by-claim record.</p></div><a class="verifier-button secondary" routerLink="/verifier/history">← History</a></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      @if (loading) { <div class="verifier-empty">Loading decision record…</div> }
      @else if (record) {
        <section class="verifier-panel">
          <div class="verifier-heading"><div><h2>{{ record.productName }}</h2><p>{{ record.supplier }}</p></div><span class="verifier-status" [attr.data-status]="record.decision">{{ record.decision.replaceAll('_', ' ') }}</span></div>
          <div class="verifier-info-grid">
            <div class="verifier-info"><span>Product status</span><strong>{{ record.productStatus.replaceAll('_', ' ') }}</strong></div>
            <div class="verifier-info"><span>Verifier</span><strong>{{ record.verifier }}</strong></div>
            <div class="verifier-info"><span>Date and time</span><strong>{{ record.decidedAt | date:'medium' }}</strong></div>
            <div class="verifier-info"><span>Product ID</span><strong>{{ record.productId }}</strong></div>
            <div class="verifier-info verifier-full"><span>Overall remarks</span><strong>{{ record.remarks || 'No overall remarks.' }}</strong></div>
          </div>
        </section>
        <section class="verifier-panel">
          <h2>Claim decisions ({{ record.claimDecisions.length }})</h2>
          @for (claim of record.claimDecisions; track claim.claimId) {
            <article class="verifier-claim">
              <div class="verifier-heading"><div><h3>{{ claim.claimTitle }}</h3><span class="verifier-muted">{{ claim.claimId }}</span></div><span class="verifier-status" [attr.data-status]="claim.decision">{{ claim.decision.replaceAll('_', ' ') }}</span></div>
              <p>{{ claim.remarks || 'No claim-specific remarks.' }}</p>
              @if (claim.decidedAt) { <div class="verifier-claim-meta">Decision time: {{ claim.decidedAt | date:'medium' }}</div> }
            </article>
          } @empty { <div class="verifier-empty">This product decision has no recorded claims.</div> }
        </section>
      }
    </section>
  `,
  styleUrl: './verifier-history-details.component.scss',
})
export class VerifierHistoryDetailsComponent implements OnInit {
  private readonly api = inject(VerifierApiService);
  private readonly recordId = inject(ActivatedRoute).snapshot.paramMap.get('recordId') ?? '';
  protected loading = true;
  protected error = '';
  protected record: VerificationHistoryDetails | null = null;

  ngOnInit(): void {
    this.api.getHistoryRecord(this.recordId).subscribe({
      next: (record) => { this.record = record; this.loading = false; },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load verification decision details.'); this.loading = false; },
    });
  }
}
