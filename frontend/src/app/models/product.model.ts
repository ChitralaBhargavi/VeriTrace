import { SustainabilityClaim } from './sustainability-claim.model';
import { UploadedDocument } from './uploaded-document.model';

export type ProductStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'REVISION_REQUIRED';

export interface Product {
  id: string;
  supplierId?: string;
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
  claims: SustainabilityClaim[];
  documents: UploadedDocument[];
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  verifierRemarks?: string | null;
}
