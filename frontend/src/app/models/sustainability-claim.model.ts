export type ClaimStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION';

export interface SustainabilityClaim {
  id: string;
  productId?: string;
  title: string;
  description: string;
  category: string;
  supportingExplanation: string;
  requiresEvidence: boolean;
  evidenceDocumentIds?: string[];
  createdAt?: string;
  status: ClaimStatus;
}
