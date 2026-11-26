import { model, Schema, Types } from 'mongoose';

export type UserRole =
  | 'ORGANIZATION_ADMIN'
  | 'SUPPLIER'
  | 'THIRD_PARTY_VERIFIER'
  | 'SUSTAINABILITY_MANAGER';
export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISABLED';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type ProductStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'REVISION_REQUIRED';
export type ClaimStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION';
export type VerificationDecision = 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED';

export interface User {
  fullName: string;
  email: string;
  passwordHash: string;
  companyName?: string;
  createdByAdminId?: Types.ObjectId;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Supplier {
  userId?: Types.ObjectId;
  organizationName: string;
  registrationNumber?: string;
  description?: string;
  businessCategory?: string;
  address?: string;
  contactName: string;
  email: string;
  phone?: string;
  country?: string;
  website?: string;
  registrationStatus: RegistrationStatus;
}

export interface Product {
  supplierId: Types.ObjectId;
  name: string;
  description: string;
  category: string;
  imageDocumentId?: Types.ObjectId;
  carbonAssessmentId?: Types.ObjectId;
  verificationClaimId?: Types.ObjectId;
  brandName?: string;
  productCode?: string;
  demoData?: boolean;
  specifications?: string;
  manufacturingLocation?: string;
  materials: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
  claimIds: Types.ObjectId[];
  documentIds: Types.ObjectId[];
  status: ProductStatus;
  verificationHistory?: Types.ObjectId[];
  qrPublicId?: string;
  qrGeneratedAt?: Date;
  submittedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface QRScanEvent {
  productId: Types.ObjectId;
  publicId: string;
  scannedAt?: Date;
}

export interface SustainabilityClaim {
  supplierId: Types.ObjectId;
  productId: Types.ObjectId;
  title: string;
  description: string;
  category: string;
  supportingExplanation: string;
  requiresEvidence: boolean;
  evidenceDocumentIds: Types.ObjectId[];
  status: ClaimStatus;
  decisionHistory?: Array<{
    verifierId: Types.ObjectId;
    decision: Exclude<ClaimStatus, 'PENDING'>;
    remarks?: string;
    decidedAt: Date;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UploadedDocument {
  supplierId: Types.ObjectId;
  productId: Types.ObjectId;
  claimId?: Types.ObjectId;
  carbonAssessmentId?: Types.ObjectId;
  activitySection?: string;
  activityKey?: string;
  activityIndex?: number;
  fileName: string;
  contentType: string;
  storageKey: string;
  size: number;
  category: string;
  kind: 'EVIDENCE' | 'PRODUCT_IMAGE';
  createdAt?: Date;
}

export interface SupplierCompanyProfile {
  userId: Types.ObjectId;
  companyName: string;
  registrationNumber?: string;
  description: string;
  businessCategory: string;
  address: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  website?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface VerificationRecord {
  productId: Types.ObjectId;
  productName: string;
  supplierId: Types.ObjectId;
  supplierName: string;
  verifierId: Types.ObjectId;
  decision: VerificationDecision;
  claimDecisions: Array<{
    claimId: Types.ObjectId;
    claimTitle: string;
    decision: ClaimStatus;
    remarks?: string;
    decidedAt?: Date;
  }>;
  remarks?: string;
  decidedAt: Date;
}

export interface Notification {
  recipientUserId: Types.ObjectId;
  type: 'registration' | 'product' | 'verification' | 'system';
  title: string;
  message: string;
  readAt?: Date;
  verificationClaimId?: Types.ObjectId;
  productId?: Types.ObjectId;
  dedupeKey?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type AdminActivityType =
  | 'SUPPLIER_REGISTERED'
  | 'ACCOUNT_APPROVED'
  | 'ACCOUNT_REJECTED'
  | 'VERIFIER_CREATED'
  | 'MANAGER_CREATED'
  | 'ACCOUNT_ACTIVATED'
  | 'ACCOUNT_DEACTIVATED';

export interface AdminActivity {
  type: AdminActivityType;
  actorUserId?: Types.ObjectId;
  targetUserId?: Types.ObjectId;
  targetName: string;
  targetEmail: string;
  details: string;
  createdAt?: Date;
}

const userSchema = new Schema<User>(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    passwordHash: { type: String, required: true },
    companyName: { type: String, trim: true },
    createdByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    role: {
      type: String,
      enum: [
        'ORGANIZATION_ADMIN',
        'SUPPLIER',
        'THIRD_PARTY_VERIFIER',
        'SUSTAINABILITY_MANAGER',
      ],
      required: true,
    },
    accountStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'DISABLED'],
      default: 'PENDING',
      required: true,
    },
  },
  { timestamps: true },
);

const supplierSchema = new Schema<Supplier>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
    organizationName: { type: String, required: true, trim: true },
    registrationNumber: { type: String, trim: true },
    description: { type: String },
    businessCategory: { type: String, trim: true },
    address: { type: String },
    contactName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    country: { type: String, trim: true },
    website: { type: String, trim: true },
    registrationStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      required: true,
    },
  },
  { timestamps: true },
);

const productSchema = new Schema<Product>(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    imageDocumentId: { type: Schema.Types.ObjectId, ref: 'UploadedDocument' },
    carbonAssessmentId: { type: Schema.Types.ObjectId, ref: 'CarbonAssessment', index: true },
    verificationClaimId: { type: Schema.Types.ObjectId, ref: 'VerificationClaim', index: true },
    brandName: { type: String, trim: true },
    productCode: { type: String, trim: true, maxlength: 80 },
    demoData: { type: Boolean, default: false, required: true },
    specifications: { type: String },
    manufacturingLocation: { type: String, trim: true },
    materials: { type: [String], default: [] },
    manufacturingProcess: { type: String },
    productionDetails: { type: String },
    claimIds: [{ type: Schema.Types.ObjectId, ref: 'SustainabilityClaim' }],
    documentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
    status: {
      type: String,
      enum: ['DRAFT', 'PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'],
      default: 'DRAFT',
      required: true,
    },
    verificationHistory: [{ type: Schema.Types.ObjectId, ref: 'VerificationRecord' }],
    qrPublicId: { type: String, unique: true, sparse: true, select: false },
    qrGeneratedAt: { type: Date },
    submittedAt: { type: Date },
  },
  { timestamps: true },
);

const sustainabilityClaimSchema = new Schema<SustainabilityClaim>(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: { type: String, required: true, trim: true },
    supportingExplanation: { type: String, required: true },
    requiresEvidence: { type: Boolean, default: true, required: true },
    evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'NEEDS_REVISION'],
      default: 'PENDING',
      required: true,
    },
    decisionHistory: [
      new Schema(
        {
          verifierId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          decision: { type: String, enum: ['ACCEPTED', 'REJECTED', 'NEEDS_REVISION'], required: true },
          remarks: { type: String, maxlength: 2000 },
          decidedAt: { type: Date, required: true },
        },
        { _id: false },
      ),
    ],
  },
  { timestamps: true },
);

const uploadedDocumentSchema = new Schema<UploadedDocument>(
  {
    supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    claimId: { type: Schema.Types.ObjectId, ref: 'SustainabilityClaim' },
    carbonAssessmentId: { type: Schema.Types.ObjectId, ref: 'CarbonAssessment', index: true },
    activitySection: { type: String, trim: true, maxlength: 40 },
    activityKey: { type: String, trim: true, maxlength: 120 },
    activityIndex: { type: Number, min: 0 },
    fileName: { type: String, required: true },
    contentType: { type: String, required: true },
    storageKey: { type: String, required: true },
    size: { type: Number, required: true, max: 5 * 1024 * 1024 },
    category: { type: String, required: true },
    kind: { type: String, enum: ['EVIDENCE', 'PRODUCT_IMAGE'], default: 'EVIDENCE', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const supplierCompanyProfileSchema = new Schema<SupplierCompanyProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    companyName: { type: String, required: true, trim: true },
    registrationNumber: { type: String, trim: true },
    description: { type: String, required: true },
    businessCategory: { type: String, required: true, trim: true },
    address: { type: String, required: true },
    contactPerson: { type: String, required: true, trim: true },
    contactEmail: { type: String, required: true, trim: true, lowercase: true },
    contactPhone: { type: String, required: true, trim: true },
    website: { type: String, trim: true },
  },
  { timestamps: true },
);

const claimDecisionSchema = new Schema<VerificationRecord['claimDecisions'][number]>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: 'SustainabilityClaim', required: true },
    claimTitle: { type: String, required: true },
    decision: { type: String, enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'NEEDS_REVISION'], required: true },
    remarks: { type: String, maxlength: 2000 },
    decidedAt: { type: Date },
  },
  { _id: false },
);

const verificationRecordSchema = new Schema<VerificationRecord>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    supplierName: { type: String, required: true },
    verifierId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    decision: {
      type: String,
      enum: ['ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'],
      required: true,
    },
    claimDecisions: { type: [claimDecisionSchema], default: [] },
    remarks: { type: String, maxlength: 4000 },
    decidedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

const qrScanEventSchema = new Schema<QRScanEvent>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    publicId: { type: String, required: true },
    scannedAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: false },
);

const notificationSchema = new Schema<Notification>(
  {
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['registration', 'product', 'verification', 'system'], required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    readAt: { type: Date },
    verificationClaimId: { type: Schema.Types.ObjectId, ref: 'VerificationClaim', index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    dedupeKey: { type: String },
  },
  { timestamps: true },
);
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const adminActivitySchema = new Schema<AdminActivity>(
  {
    type: {
      type: String,
      enum: [
        'SUPPLIER_REGISTERED',
        'ACCOUNT_APPROVED',
        'ACCOUNT_REJECTED',
        'VERIFIER_CREATED',
        'MANAGER_CREATED',
        'ACCOUNT_ACTIVATED',
        'ACCOUNT_DEACTIVATED',
      ],
      required: true,
    },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    targetName: { type: String, required: true },
    targetEmail: { type: String, required: true },
    details: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const UserModel = model<User>('User', userSchema);
export const SupplierModel = model<Supplier>('Supplier', supplierSchema);
export const ProductModel = model<Product>('Product', productSchema);
export const SustainabilityClaimModel = model<SustainabilityClaim>(
  'SustainabilityClaim',
  sustainabilityClaimSchema,
);
export const UploadedDocumentModel = model<UploadedDocument>('UploadedDocument', uploadedDocumentSchema);
export const VerificationRecordModel = model<VerificationRecord>(
  'VerificationRecord',
  verificationRecordSchema,
);
export const NotificationModel = model<Notification>('Notification', notificationSchema);
export const AdminActivityModel = model<AdminActivity>('AdminActivity', adminActivitySchema);
export const SupplierCompanyProfileModel = model<SupplierCompanyProfile>(
  'SupplierCompanyProfile',
  supplierCompanyProfileSchema,
);
export const QRScanEventModel = model<QRScanEvent>('QRScanEvent', qrScanEventSchema);
export * from './carbon.model';
export * from './carbon-draft.model';
export * from './registration.model';
export * from './verification-claim.model';
