import { ProductStatus } from './product.model';

export type AnalyticsRole = 'admin' | 'supplier' | 'verifier' | 'manager';
export type AnalyticsClaimCounts = {
  ACCEPTED: number;
  REJECTED: number;
  NEEDS_REVISION: number;
  PENDING: number;
};

export interface AnalyticsProduct {
  id: string;
  name: string;
  category: string;
  status: ProductStatus;
  supplier: string;
  submittedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AnalyticsDecision {
  productId: string;
  product: string;
  supplier: string;
  decision: 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED';
  decidedAt: string;
  claimCounts: AnalyticsClaimCounts;
}

export interface RoleAnalytics {
  role: string;
  counts: {
    totalProducts: number;
    totalSuppliers: number;
    totalUsers?: number;
    pendingSupplierApprovals?: number;
    totalSubmitted: number;
    totalClaims: number;
    claimCounts: AnalyticsClaimCounts;
    productCounts: Record<string, number>;
  };
  products: AnalyticsProduct[];
  decisions: AnalyticsDecision[];
  claims: Array<{ productId: string; status: string; createdAt: string | null }>;
  registrations: Array<{ createdAt: string | null; accountStatus: string }>;
  platformActivities: Array<{ type: string; createdAt: string | null }>;
}

export interface ChartSeries {
  name: string;
  values: number[];
  color: string;
}

export interface InteractiveChartModel {
  kind: 'bar' | 'line' | 'doughnut';
  labels: string[];
  series: ChartSeries[];
  unit?: string;
  details?: string[];
}
