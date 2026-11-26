import { ProductStatus } from './product.model';
import { SustainabilityClaim } from './sustainability-claim.model';
import { UploadedDocument } from './uploaded-document.model';

export interface Supplier {
  id: string;
  organizationName: string;
  contactName: string;
  email: string;
  country?: string;
  website?: string;
  registrationStatus: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface CompanyProfile {
  id?: string;
  companyName: string;
  registrationNumber?: string;
  description: string;
  businessCategory: string;
  address: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  website?: string;
}

export interface SupplierProduct {
  id: string;
  name: string;
  description: string;
  category: string;
  productCode?: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
  imageDocumentId?: string;
  carbonAssessmentId?: string;
  claimIds: string[];
  documentIds: string[];
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  verifierRemarks: string | null;
  qr?: ProductQr | null;
}

export interface ProductQr {
  publicId: string;
  status: 'ACTIVE';
  generatedAt?: string;
  publicUrl: string;
  imageUrl: string;
}

export interface SupplierProductInput {
  name: string;
  description: string;
  category: string;
  productCode?: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
}

export interface SupplierProductDetails extends Omit<SupplierProduct, 'claimIds' | 'documentIds'> {
  claims: SustainabilityClaim[];
  documents: UploadedDocument[];
  verificationDecision?: string | null;
}

export interface SupplierDashboard {
  counts: {
    totalProducts: number;
    draftProducts: number;
    pendingVerification: number;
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
    updatedAt: string;
    submittedAt?: string;
    verifierRemarks: string | null;
  }>;
}

export interface SupplierClaimInput {
  title: string;
  description: string;
  category: string;
  supportingExplanation: string;
  requiresEvidence: boolean;
}

export interface SupplierDocument extends UploadedDocument {
  downloadUrl: string;
}
