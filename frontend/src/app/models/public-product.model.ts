export interface PublicProduct {
  name: string;
  description: string;
  category: string;
  imageUrl?: string;
  supplier: string;
  materials: string[];
  manufacturingLocation?: string;
  manufacturingProcess?: string;
  productionDetails?: string;
  status: 'ACCEPTED';
  verifiedAt: string;
  verifierSummary: string | null;
  claims: Array<{
    title: string;
    description: string;
    category: string;
    status: 'ACCEPTED';
  }>;
  carbonAssessment: {
    status: 'ACCEPTED';
    productionBatchId: string;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    productionQuantity: number;
    productionUnit: string;
    manufacturingLocation: string;
  } | null;
  verificationHistory: Array<{
    decision: string;
    decidedAt: string;
  }>;
  verificationStatement: string;
}
