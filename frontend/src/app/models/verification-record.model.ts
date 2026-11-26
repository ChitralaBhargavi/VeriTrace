import { ClaimStatus } from './sustainability-claim.model';

export interface VerificationRecord {
  id: string;
  productId: string;
  verifierId: string;
  decision: 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED';
  claimDecisions: Array<{
    claimId: string;
    decision: ClaimStatus;
    remarks?: string;
    decidedAt?: string;
  }>;
  remarks?: string;
  decidedAt: string;
}
