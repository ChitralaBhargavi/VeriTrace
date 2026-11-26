import { ClaimStatus } from './sustainability-claim.model';
import { ProductStatus } from './product.model';
import { ProductQr } from './supplier.model';

export interface ManagerProductSummary {
  id: string;
  name: string;
  category: string;
  status: ProductStatus;
  submittedAt?: string;
  updatedAt?: string;
  supplier: string;
}

export interface ManagerDashboard {
  counts: {
    totalProducts: number;
    accepted: number;
    rejected: number;
    pending: number;
    underReview: number;
    revisionRequired: number;
  };
  recentlyUpdated: ManagerProductSummary[];
}

export interface ManagerProductDetails extends Omit<ManagerProductSummary, 'supplier'> {
  description: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
  imageDocumentId?: string;
  createdAt: string;
  supplier: {
    id: string;
    name: string;
    email: string;
    companyName?: string;
    registrationNumber?: string;
    description?: string;
    businessCategory?: string;
    address?: string;
    contactPhone?: string;
    website?: string;
  };
  claims: Array<{
    id: string;
    title: string;
    description: string;
    category: string;
    supportingExplanation: string;
    requiresEvidence: boolean;
    status: ClaimStatus;
    decisionHistory: Array<{
      verifier: string;
      decision: Exclude<ClaimStatus, 'PENDING'>;
      remarks?: string;
      decidedAt: string;
    }>;
    evidence: ManagerDocument[];
  }>;
  documents: ManagerDocument[];
  verificationHistory: Array<{
    id: string;
    decision: 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED';
    remarks?: string;
    decidedAt: string;
    verifier: string;
    claimDecisions: Array<{
      claimId: string;
      claimTitle: string;
      decision: ClaimStatus;
      remarks?: string;
      decidedAt?: string;
    }>;
  }>;
  carbonAssessment: {
    status: string;
    productionBatchId: string;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    productionQuantity: number;
    productionUnit: string;
    manufacturingLocation: string;
  } | null;
  qr?: ProductQr | null;
}

export interface ManagerDocument {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  category: string;
  kind?: 'EVIDENCE' | 'PRODUCT_IMAGE';
  claimId?: string;
  claimTitle?: string;
  createdAt: string;
}
