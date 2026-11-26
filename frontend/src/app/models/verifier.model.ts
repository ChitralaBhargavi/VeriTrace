import { ProductStatus } from './product.model';
import { ClaimStatus } from './sustainability-claim.model';
import { ProductQr } from './supplier.model';

export type ClaimVerificationDecision = 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION';
export type ProductVerificationDecision = 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED';

export interface VerifierDashboard {
  counts: {
    totalSubmitted: number;
    pendingReviews: number;
    underReview: number;
    acceptedProducts: number;
    rejectedProducts: number;
    revisionRequired: number;
  };
  recentProducts: Array<{
    id: string;
    name: string;
    category: string;
    status: ProductStatus;
    submittedAt?: string;
    supplier: string;
  }>;
}

export interface VerifierProductSummary {
  id: string;
  name: string;
  category: string;
  status: ProductStatus;
  submittedAt?: string;
  updatedAt?: string;
  supplier: string;
}

export interface ClaimDecisionHistoryItem {
  verifierId: string;
  decision: ClaimVerificationDecision;
  remarks?: string;
  decidedAt: string;
}

export interface VerifierEvidence {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  category: string;
  createdAt: string;
}

export interface VerifierClaim {
  id: string;
  title: string;
  description: string;
  category: string;
  supportingExplanation: string;
  requiresEvidence: boolean;
  status: ClaimStatus;
  decisionHistory: ClaimDecisionHistoryItem[];
  evidence: VerifierEvidence[];
}

export interface VerifierDocument extends VerifierEvidence {
  kind: 'EVIDENCE' | 'PRODUCT_IMAGE';
  claimId?: string;
  claimTitle?: string;
}

export interface VerifierProductDetails {
  id: string;
  name: string;
  description: string;
  category: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
  imageDocumentId?: string;
  status: ProductStatus;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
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
  claims: VerifierClaim[];
  documents: VerifierDocument[];
  priorDecisions: Array<{
    id: string;
    decision: ProductVerificationDecision;
    remarks?: string;
    decidedAt: string;
    verifierId: string;
  }>;
  qr?: ProductQr | null;
}

export interface VerificationHistoryEntry {
  id: string;
  productId: string;
  productName: string;
  supplier: string;
  verifier: string;
  claimDecisions: Array<{
    claimId: string;
    decision: ClaimStatus;
    remarks?: string;
    decidedAt?: string;
  }>;
  decision: ProductVerificationDecision;
  remarks?: string;
  decidedAt: string;
}

export interface VerificationHistoryDetails extends VerificationHistoryEntry {
  productStatus: ProductStatus;
  claimDecisions: Array<{
    claimId: string;
    claimTitle: string;
    decision: ClaimStatus;
    remarks?: string;
    decidedAt?: string;
  }>;
}
