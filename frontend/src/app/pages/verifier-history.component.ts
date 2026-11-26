import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VerificationHistoryEntry } from '../models/verifier.model';
import { VerifierApiService } from '../services/verifier-api.service';
import { verifierErrorMessage } from './verifier-page-utils';

@Component({
  selector: 'app-verifier-history',
  imports: [DatePipe, RouterLink],
  template: `
    <section class="verifier-page">
      <header class="verifier-heading"><div><span class="verifier-eyebrow">AUDITABLE REVIEW RECORDS</span><h1>Verification history</h1><p>Previous claim and product outcomes remain available after supplier resubmissions.</p></div></header>
      @if (error) { <div class="verifier-alert" role="alert">{{ error }}</div> }
      <section class="verifier-panel">
        @if (loading) { <div class="verifier-empty">Loading verification history…</div> }
        @else if (records.length === 0) { <div class="verifier-empty">No verification decisions have been recorded.</div> }
        @else { <div class="verifier-table-wrap"><table class="verifier-table"><thead><tr><th>Date</th><th>Product</th><th>Supplier</th><th>Verifier</th><th>Outcome</th><th>Remarks</th><th></th></tr></thead><tbody>
          @for (record of records; track record.id) { <tr><td>{{ record.decidedAt | date:'medium' }}</td><td>{{ record.productName }}</td><td>{{ record.supplier }}</td><td>{{ record.verifier }}</td><td><span class="verifier-status" [attr.data-status]="record.decision">{{ record.decision.replaceAll('_', ' ') }}</span></td><td>{{ record.remarks || '—' }}</td><td><a [routerLink]="['/verifier/history', record.id]">Details</a></td></tr> }
        </tbody></table></div> }
      </section>
    </section>
  `,
  styleUrl: './verifier-history.component.scss',
})
export class VerifierHistoryComponent implements OnInit {
  private readonly api = inject(VerifierApiService);
  protected loading = true;
  protected error = '';
  protected records: VerificationHistoryEntry[] = [];

  ngOnInit(): void {
    this.api.getHistory().subscribe({
      next: (records) => { this.records = records; this.loading = false; },
      error: (error: unknown) => { this.error = verifierErrorMessage(error, 'Could not load verification history.'); this.loading = false; },
    });
  }
}
