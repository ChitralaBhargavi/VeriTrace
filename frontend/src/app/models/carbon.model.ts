export type CarbonReviewStatus =
  | 'PENDING_REVIEW'
  | 'ACCEPTED'
  | 'REVISION_REQUIRED'
  | 'REJECTED';

export interface CarbonActivityInput {
  key?: string;
  quantity?: number;
  unit?: string;
  evidenceDocumentIds: string[];
}

export interface CarbonMaterialInput extends CarbonActivityInput {
  category?: string;
  recycledPercentage?: number;
  supplier?: string;
}

export interface CarbonTransportInput {
  mode?: 'ROAD' | 'RAIL' | 'AIR' | 'SEA';
  vehicleType?: string;
  origin?: string;
  destination?: string;
  distanceKm?: number;
  cargoTonnes?: number;
  trips?: number;
  evidenceDocumentIds: string[];
}

export interface CarbonAssessmentInput {
  productionBatchId?: string;
  reportingPeriodStart?: string;
  reportingPeriodEnd?: string;
  productionQuantity?: number;
  productionUnit?: string;
  batchSize?: number;
  manufacturingLocation?: string;
  electricity: {
    quantityKwh?: number;
    source?: 'GRID' | 'RENEWABLE' | 'MIXED';
    renewablePercentage?: number;
    evidenceDocumentIds: string[];
  };
  fuels: CarbonActivityInput[];
  materials: CarbonMaterialInput[];
  transportation: CarbonTransportInput[];
  waste: {
    generatedQuantity?: number;
    unit?: string;
    recycledQuantity?: number;
    landfilledQuantity?: number;
    incineratedQuantity?: number;
    otherDisposalQuantity?: number;
    otherDisposalMethod?: string;
    evidenceDocumentIds: string[];
  };
  water: {
    quantity?: number;
    unit?: 'L' | 'm3';
    source?: string;
    wastewaterTreatment?: string;
    wastewaterQuantity?: number;
    evidenceDocumentIds: string[];
  };
}

export interface CarbonAssessment extends CarbonAssessmentInput {
  id?: string;
  productId?: string;
  review: {
    status: CarbonReviewStatus;
    remarks?: string;
    decidedAt?: string;
    history?: Array<{
      status: Exclude<CarbonReviewStatus, 'PENDING_REVIEW'>;
      remarks: string;
      decidedAt: string;
    }>;
  };
}

export interface CarbonDocument {
  id: string;
  fileName: string;
  category: string;
  kind: 'EVIDENCE' | 'PRODUCT_IMAGE';
  contentType: string;
  size: number;
}
