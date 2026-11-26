import { CarbonAssessment } from './carbon.model';
import { ProductStatus } from './product.model';

export type VerificationClaimStatus =
  | 'PENDING_ASSIGNMENT'
  | 'ASSIGNED'
  | 'IN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMITTED';

export interface VerificationClaimSummary {
  id: string;
  productId: string;
  productName: string;
  supplierId: string;
  supplierName: string;
  status: VerificationClaimStatus;
  cycle: number;
  submittedAt: string;
  assignedAt?: string;
  assignedVerifier: { id: string; name: string; organization?: string } | null;
  review?: {
    verifierId: string;
    comments: string;
    rejectionReason?: string;
    decidedAt: string;
  };
}

export interface VerificationClaimDetails extends VerificationClaimSummary {
  product: {
    id: string;
    name: string;
    description: string;
    category: string;
    brandName?: string;
    productCode?: string;
    specifications?: string;
    manufacturingLocation?: string;
    materials: string[];
    manufacturingProcess?: string;
    productionDetails?: string;
    status: ProductStatus;
  };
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
    applicationProfile?: Record<string, unknown>;
  };
  carbonAssessment: CarbonAssessment | null;
  claims: Array<{
    id: string;
    title: string;
    description: string;
    category: string;
    supportingExplanation: string;
    status: string;
    evidenceDocumentIds: string[];
  }>;
  evidence: Array<{
    id: string;
    fileName: string;
    contentType: string;
    size: number;
    category: string;
    claimId?: string;
    activitySection?: string;
  }>;
  assignment: { verifierId?: string; assignedByAdminId?: string; assignedAt?: string };
  history: Array<{
    action: string;
    actorUserId: string;
    actorName: string;
    fromStatus?: VerificationClaimStatus;
    toStatus: VerificationClaimStatus;
    verifierId?: string;
    previousVerifierId?: string;
    comments?: string;
    reason?: string;
    at: string;
  }>;
}

export interface UserNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt?: string;
  createdAt: string;
  verificationClaimId?: string;
  productId?: string;
}
