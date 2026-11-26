import { DatePipe } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import {
  AnalyticsProduct,
  AnalyticsRole,
  InteractiveChartModel,
  RoleAnalytics,
} from '../models/analytics.model';
import { AnalyticsApiService } from '../services/analytics-api.service';
import { InteractiveChartComponent } from './interactive-chart.component';

const statuses = ['ACCEPTED', 'PENDING', 'UNDER_REVIEW', 'REJECTED', 'REVISION_REQUIRED', 'DRAFT'] as const;
const statusLabels = ['Accepted', 'Pending', 'Under review', 'Rejected', 'Revision required', 'Draft'];
const palette = ['#19764f', '#d2a23b', '#6682a0', '#bd6252', '#8e75a6'];
@Component({
  selector: 'app-role-analytics-dashboard',
  standalone: true,
  styleUrl: './role-analytics-dashboard.component.scss',
  imports: [DatePipe, InteractiveChartComponent],
  template: `
    @if (loading) { <div class="analytics-state" role="status">Loading role analytics…</div> }
    @else if (error) { <div class="analytics-state analytics-error" role="alert">{{ error }}</div> }
    @else if (data) {
      <section class="analytics-dashboard" aria-label="Interactive dashboard analytics">
        <div class="analytics-title-row">
          <div><span class="analytics-eyebrow">LIVE PLATFORM ANALYTICS</span><h2>{{ heading }}</h2><p>Charts use role-authorized VeriTrace product and review records.</p></div>
          <button type="button" class="analytics-reset" (click)="resetFilters()">Reset filters</button>
        </div>
        <div class="analytics-filters" aria-label="Dashboard filters">
          <label>From <input type="date" [value]="fromDate" (change)="setDate('fromDate', $event)"></label>
          <label>To <input type="date" [value]="toDate" (change)="setDate('toDate', $event)"></label>
          <label>Category
            <select [value]="category" (change)="category = valueOf($event)">
              <option value="">All categories</option>
              @for (option of categories; track option) { <option [value]="option">{{ option }}</option> }
            </select>
          </label>
          <label>Status
            <select [value]="status" (change)="status = valueOf($event)">
              <option value="">All statuses</option>
              @for (option of statuses; track option.value) { <option [value]="option.value">{{ option.label }}</option> }
            </select>
          </label>
          @if (role !== 'supplier') {
            <label>Supplier
              <select [value]="supplier" (change)="supplier = valueOf($event)">
                <option value="">All suppliers</option>
                @for (option of suppliers; track option) { <option [value]="option">{{ option }}</option> }
              </select>
            </label>
          }
        </div>
        <div class="analytics-stat-grid">
          @for (card of summaryCards; track card.label) {
            <article class="analytics-stat"><span>{{ card.label }}</span><strong>{{ card.value }}</strong></article>
          }
        </div>
        <div class="analytics-chart-grid">
          <article class="analytics-chart-card"><header><h3>{{ role === 'admin' ? 'Platform Product Status' : role === 'verifier' ? 'Verification Status' : role === 'supplier' ? 'My Product Status' : 'Product Verification Status' }}</h3><p>Product records in the current selection.</p></header>
            <app-interactive-chart [chart]="statusChart" ariaLabel="Product status distribution"></app-interactive-chart>
          </article>
          @if (role === 'admin') {
            <article class="analytics-chart-card"><header><h3>Supplier Product Comparison</h3><p>Submitted, accepted, pending and rejected product counts by supplier.</p></header>
              <app-interactive-chart [chart]="supplierChart" ariaLabel="Products by supplier"></app-interactive-chart>
            </article>
          }
          @if (role === 'supplier') {
            <article class="analytics-chart-card"><header><h3>Product Category Distribution</h3><p>Your product counts grouped by category.</p></header>
              <app-interactive-chart [chart]="categoryChart" ariaLabel="Supplier product categories"></app-interactive-chart>
            </article>
          }
          @if (role === 'verifier') {
            <article class="analytics-chart-card"><header><h3>Supplier Review Comparison</h3><p>Products by current status for each supplier.</p></header>
              <app-interactive-chart [chart]="supplierChart" ariaLabel="Verifier supplier review counts"></app-interactive-chart>
            </article>
          }
          @if (role === 'manager') {
            <article class="analytics-chart-card"><header><h3>Product Category Distribution</h3><p>Visible catalogue counts by category.</p></header>
              <app-interactive-chart [chart]="categoryChart" ariaLabel="Product category distribution"></app-interactive-chart>
            </article>
          }
          <article class="analytics-chart-card"><header><h3>{{ trendTitle }}</h3><p>{{ trendDescription }}</p></header>
            <app-interactive-chart [chart]="trendChart" ariaLabel="Records over time"></app-interactive-chart>
          </article>
          <article class="analytics-chart-card"><header><h3>{{ role === 'supplier' ? 'My Sustainability Claim Decisions' : 'Sustainability Claim Decisions' }}</h3><p>Claim counts from role-authorized records in VeriTrace.</p></header>
            <app-interactive-chart [chart]="claimChart" ariaLabel="Sustainability claim decision distribution"></app-interactive-chart>
          </article>
        </div>
        <section class="analytics-recent">
          <header><h3>Recent record summary</h3><span>{{ filteredProducts.length }} products in current view</span></header>
          @if (filteredProducts.length) {
            <div class="analytics-table-scroll"><table><thead><tr><th>Product</th><th>Supplier</th><th>Category</th><th>Status</th><th>Submission date</th></tr></thead><tbody>
              @for (product of filteredProducts.slice(0, 8); track product.id) {
                <tr><td>{{ product.name }}</td><td>{{ product.supplier }}</td><td>{{ product.category }}</td><td><span class="analytics-status" [attr.data-status]="product.status">{{ product.status.replaceAll('_', ' ') }}</span></td><td>{{ product.submittedAt ? (product.submittedAt | date:'mediumDate') : 'Not submitted' }}</td></tr>
              }
            </tbody></table></div>
          } @else { <p class="analytics-empty">No products match these filters.</p> }
          @if (role === 'supplier' || role === 'manager') { <p class="analytics-readonly">This analytics view is read-only and uses only products available to your role.</p> }
        </section>
      </section>
    }
  `,
})
export class RoleAnalyticsDashboardComponent implements OnInit {
  @Input({ required: true }) role!: AnalyticsRole;
  private readonly api = inject(AnalyticsApiService);
  protected data: RoleAnalytics | null = null;
  protected loading = true;
  protected error = '';
  protected category = '';
  protected status = '';
  protected supplier = '';
  protected fromDate = '';
  protected toDate = '';
  protected readonly statuses = [
    { value: 'DRAFT', label: 'Draft' },
    { value: 'ACCEPTED', label: 'Accepted' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'UNDER_REVIEW', label: 'Under review' },
    { value: 'REJECTED', label: 'Rejected' },
    { value: 'REVISION_REQUIRED', label: 'Revision required' },
  ];

  ngOnInit(): void {
    this.api.get(this.role).subscribe({
      next: (data) => { this.data = data; this.loading = false; },
      error: () => { this.error = 'Could not load analytics for this workspace. Try again later.'; this.loading = false; },
    });
  }

  protected get heading(): string {
    return {
      admin: 'Platform analytics',
      supplier: 'My company analytics',
      verifier: 'Verification analytics',
      manager: 'Sustainability analytics',
    }[this.role];
  }

  protected get categories(): string[] {
    return [...new Set((this.data?.products ?? []).map((product) => product.category))].sort();
  }

  protected get suppliers(): string[] {
    return [...new Set((this.data?.products ?? []).map((product) => product.supplier))].sort();
  }

  protected get filteredProducts(): AnalyticsProduct[] {
    return (this.data?.products ?? []).filter((product) => {
      const date = product.submittedAt ?? product.createdAt;
      return (!this.category || product.category === this.category) &&
        (!this.status || product.status === this.status) &&
        (!this.supplier || product.supplier === this.supplier) &&
        (!this.fromDate || Boolean(date && date.slice(0, 10) >= this.fromDate)) &&
        (!this.toDate || Boolean(date && date.slice(0, 10) <= this.toDate));
    });
  }

  private get filteredProductIds(): Set<string> {
    return new Set(this.filteredProducts.map((product) => product.id));
  }

  private isDateInRange(date: string | null): boolean {
    const day = date?.slice(0, 10);
    return Boolean(day) && (!this.fromDate || day! >= this.fromDate) && (!this.toDate || day! <= this.toDate);
  }

  private get filteredClaims() {
    const productIds = this.filteredProductIds;
    return (this.data?.claims ?? []).filter((claim) =>
      productIds.has(claim.productId) && this.isDateInRange(claim.createdAt),
    );
  }

  private get filteredDecisions() {
    const productIds = this.filteredProductIds;
    return (this.data?.decisions ?? []).filter((decision) =>
      productIds.has(decision.productId) && this.isDateInRange(decision.decidedAt),
    );
  }

  protected get summaryCards(): Array<{ label: string; value: string | number }> {
    const products = this.filteredProducts;
    const byStatus = (state: string) => products.filter((product) => product.status === state).length;
    const supplierCount = new Set(products.map((product) => product.supplier)).size;
    const common = [
      { label: 'Total products', value: products.length },
      { label: 'Accepted', value: byStatus('ACCEPTED') },
      { label: 'Pending', value: byStatus('PENDING') },
      { label: 'Under review', value: byStatus('UNDER_REVIEW') },
      { label: 'Rejected', value: byStatus('REJECTED') },
      { label: 'Revision required', value: byStatus('REVISION_REQUIRED') },
    ];
    if (this.role === 'admin') return [
      { label: 'Registered users', value: this.data?.counts.totalUsers ?? 0 },
      { label: 'Suppliers with products in view', value: supplierCount },
      { label: 'Pending supplier approvals', value: this.data?.counts.pendingSupplierApprovals ?? 0 },
      { label: 'Total products', value: products.length },
      { label: 'Products pending verification', value: byStatus('PENDING') + byStatus('UNDER_REVIEW') },
      { label: 'Accepted products', value: byStatus('ACCEPTED') },
      { label: 'Rejected products', value: byStatus('REJECTED') },
      { label: 'Revision required', value: byStatus('REVISION_REQUIRED') },
      { label: 'Total claims', value: this.filteredClaims.length },
      { label: 'Accepted claims', value: this.countClaims('ACCEPTED') },
      { label: 'Claims awaiting decision', value: this.countClaims('PENDING') },
    ];
    if (this.role === 'supplier') return [
      ...common.slice(0, 2),
      { label: 'Draft products', value: byStatus('DRAFT') },
      { label: 'Submitted products', value: products.filter((product) => product.status !== 'DRAFT').length },
      ...common.slice(2),
      { label: 'Total claims', value: this.filteredClaims.length },
    ];
    if (this.role === 'verifier') return [
      { label: 'Submitted products', value: products.filter((product) => product.status !== 'DRAFT').length },
      { label: 'Pending reviews', value: byStatus('PENDING') },
      { label: 'Under review', value: byStatus('UNDER_REVIEW') },
      { label: 'Accepted', value: byStatus('ACCEPTED') },
      { label: 'Rejected', value: byStatus('REJECTED') },
      { label: 'Revision required', value: byStatus('REVISION_REQUIRED') },
      { label: 'Claims reviewed', value: this.filteredClaims.filter((claim) => claim.status !== 'PENDING').length },
    ];
    return [
      ...common.slice(0, 2),
      { label: 'Pending products', value: byStatus('PENDING') },
      { label: 'Rejected products', value: byStatus('REJECTED') },
      { label: 'Suppliers with products in view', value: supplierCount },
      { label: 'Total claims', value: this.filteredClaims.length },
    ];
  }

  protected get statusChart(): InteractiveChartModel {
    const values = statuses.map((state) => this.filteredProducts.filter((product) => product.status === state).length);
    return { kind: 'doughnut', labels: [...statusLabels], series: [{ name: 'Products', values, color: palette[0] }], unit: 'products' };
  }

  protected get categoryChart(): InteractiveChartModel {
    const entries = this.group(this.filteredProducts, (product) => product.category);
    return { kind: 'doughnut', labels: entries.map(([label]) => label), series: [{ name: 'Products', values: entries.map(([, value]) => value), color: palette[0] }], unit: 'products' };
  }

  protected get claimChart(): InteractiveChartModel {
    const values = [
      this.countClaims('ACCEPTED'),
      this.countClaims('PENDING'),
      this.countClaims('REJECTED'),
      this.countClaims('NEEDS_REVISION'),
    ];
    return { kind: 'doughnut', labels: ['Accepted claims', 'Pending claims', 'Rejected claims', 'Revision requested'], series: [{ name: 'Claims', values, color: palette[0] }], unit: 'claims', details: ['Accepted claim decisions', 'Awaiting a verifier decision', 'Rejected claim decisions', 'Claims with requested revisions'] };
  }

  private countClaims(status: string): number {
    return this.filteredClaims.filter((claim) => claim.status === status).length;
  }

  protected get supplierChart(): InteractiveChartModel {
    const labels = this.suppliers.slice(0, 8);
    const products = this.filteredProducts;
    const valuesFor = (state?: string) => labels.map((label) => products.filter((product) => product.supplier === label && (!state || product.status === state)).length);
    return {
      kind: 'bar',
      labels,
      series: [
        { name: 'Submitted', values: valuesFor(), color: '#6682a0' },
        { name: 'Accepted', values: valuesFor('ACCEPTED'), color: '#19764f' },
        { name: 'Pending', values: valuesFor('PENDING'), color: '#d2a23b' },
        { name: 'Rejected', values: valuesFor('REJECTED'), color: '#bd6252' },
      ],
      unit: 'products',
    };
  }

  protected get trendTitle(): string {
    return this.role === 'admin' ? 'Platform Activity Trend' : this.role === 'verifier' ? 'Verification Activity' : this.role === 'supplier' ? 'Product Submission Trend' : 'Catalogue Submission Trend';
  }

  protected get trendDescription(): string {
    return this.role === 'admin'
      ? 'Database-recorded activity events, submissions, decisions and registrations. No synthetic history is added.'
      : 'Historical product submissions and decisions recorded in VeriTrace; no synthetic history is added.';
  }

  protected get trendChart(): InteractiveChartModel {
    const entries = new Map<string, { submissions: number; decisions: number; registrations: number; activities: number }>();
    const add = (date: string | null, key: 'submissions' | 'decisions' | 'registrations' | 'activities') => {
      if (!date) return;
      const month = date.slice(0, 7);
      const value = entries.get(month) ?? { submissions: 0, decisions: 0, registrations: 0, activities: 0 };
      value[key] += 1;
      entries.set(month, value);
    };
    for (const product of this.filteredProducts) add(product.submittedAt, 'submissions');
    for (const decision of this.filteredDecisions) add(decision.decidedAt, 'decisions');
    for (const registration of this.data?.registrations ?? []) {
      if (this.isDateInRange(registration.createdAt)) add(registration.createdAt, 'registrations');
    }
    if (this.role === 'admin') {
      for (const activity of this.data?.platformActivities ?? []) {
        if (this.isDateInRange(activity.createdAt)) add(activity.createdAt, 'activities');
      }
    }
    const relevantMonths = (entry: { submissions: number; decisions: number; registrations: number; activities: number }) =>
      this.role === 'admin'
        ? entry.submissions + entry.decisions + entry.registrations + entry.activities > 0
        : this.role === 'verifier'
          ? entry.decisions > 0
          : entry.submissions > 0;
    const labels = [...entries.entries()]
      .filter(([, value]) => relevantMonths(value))
      .map(([month]) => month)
      .sort()
      .slice(-8);
    const series = this.role === 'admin'
      ? [
          { name: 'Product submissions', values: labels.map((label) => entries.get(label)?.submissions ?? 0), color: '#19764f' },
          { name: 'Verification decisions', values: labels.map((label) => entries.get(label)?.decisions ?? 0), color: '#6682a0' },
          { name: 'Supplier registrations', values: labels.map((label) => entries.get(label)?.registrations ?? 0), color: '#d2a23b' },
          { name: 'Platform activity events', values: labels.map((label) => entries.get(label)?.activities ?? 0), color: '#8e75a6' },
        ]
      : this.role === 'verifier'
        ? [{ name: 'Decisions', values: labels.map((label) => entries.get(label)?.decisions ?? 0), color: '#6682a0' }]
        : [{ name: 'Submissions', values: labels.map((label) => entries.get(label)?.submissions ?? 0), color: '#19764f' }];
    return { kind: 'line', labels, series, unit: 'records' };
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  protected setDate(key: 'fromDate' | 'toDate', event: Event): void {
    this[key] = (event.target as HTMLInputElement).value;
  }

  protected resetFilters(): void {
    this.category = '';
    this.status = '';
    this.supplier = '';
    this.fromDate = '';
    this.toDate = '';
  }

  private group<T>(items: T[], keyOf: (item: T) => string): Array<[string, number]> {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
    return [...counts.entries()].sort((first, second) => second[1] - first[1]);
  }
}
