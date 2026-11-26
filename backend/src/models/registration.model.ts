import { model, Schema, Types } from 'mongoose';

export type RegistrationRole = 'SUPPLIER' | 'THIRD_PARTY_VERIFIER';
export type RegistrationReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type RegistrationEmailStatus = 'NOT_CONFIGURED' | 'SENT' | 'FAILED';

export interface RegistrationApplication {
  applicantUserId: Types.ObjectId;
  requestedRole: RegistrationRole;
  organizationName: string;
  profile: Record<string, unknown>;
  status: RegistrationReviewStatus;
  submittedAt: Date;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;
  internalReviewNote?: string;
  emailStatus?: RegistrationEmailStatus;
  emailError?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface RegistrationDocument {
  applicantUserId: Types.ObjectId;
  fileName: string;
  storageKey: string;
  contentType: string;
  size: number;
  category: string;
  uploadedAt: Date;
  createdAt?: Date;
}

const registrationApplicationSchema = new Schema<RegistrationApplication>({
  applicantUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  requestedRole: { type: String, enum: ['SUPPLIER', 'THIRD_PARTY_VERIFIER'], required: true, index: true },
  organizationName: { type: String, required: true, trim: true, maxlength: 200 },
  profile: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', required: true, index: true },
  submittedAt: { type: Date, required: true, default: Date.now },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  rejectionReason: { type: String, trim: true, maxlength: 4000 },
  internalReviewNote: { type: String, trim: true, maxlength: 4000 },
  emailStatus: { type: String, enum: ['NOT_CONFIGURED', 'SENT', 'FAILED'] },
  emailError: { type: String, maxlength: 1000 },
}, { timestamps: true });

const registrationDocumentSchema = new Schema<RegistrationDocument>({
  applicantUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  fileName: { type: String, required: true, maxlength: 255 },
  storageKey: { type: String, required: true, unique: true },
  contentType: { type: String, required: true, enum: ['application/pdf', 'image/jpeg', 'image/png'] },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  category: { type: String, required: true, trim: true, maxlength: 100 },
  uploadedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: { createdAt: true, updatedAt: false } });

export const RegistrationApplicationModel = model<RegistrationApplication>(
  'RegistrationApplication',
  registrationApplicationSchema,
);
export const RegistrationDocumentModel = model<RegistrationDocument>(
  'RegistrationDocument',
  registrationDocumentSchema,
);
