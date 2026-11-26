export interface UploadedDocument {
  id: string;
  productId?: string;
  fileName: string;
  contentType: string;
  size: number;
  category: string;
  kind: 'EVIDENCE' | 'PRODUCT_IMAGE';
  claimId?: string;
  carbonAssessmentId?: string;
  activitySection?: string;
  activityKey?: string;
  activityIndex?: number;
  createdAt: string;
}
