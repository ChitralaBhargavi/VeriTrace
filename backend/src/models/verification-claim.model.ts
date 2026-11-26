import { model, Schema, Types } from 'mongoose';

export type VerificationClaimStatus =
  | 'PENDING_ASSIGNMENT'
  | 'ASSIGNED'
  | 'IN_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMITTED';

export interface VerificationClaim {
  productId: Types.ObjectId;
  supplierId: Types.ObjectId;
  carbonAssessmentId: Types.ObjectId;
  evidenceDocumentIds: Types.ObjectId[];
  status: VerificationClaimStatus;
  cycle: number;
  submittedAt: Date;
  assignedVerifierId?: Types.ObjectId;
  assignedByAdminId?: Types.ObjectId;
  assignedAt?: Date;
  review?: {
    verifierId: Types.ObjectId;
    comments: string;
    rejectionReason?: string;
    decidedAt: Date;
  };
  history: Array<{
    action: 'SUBMITTED' | 'ASSIGNED' | 'REASSIGNED' | 'STARTED' | 'VERIFIED' | 'REJECTED' | 'RESUBMITTED';
    actorUserId: Types.ObjectId;
    fromStatus?: VerificationClaimStatus;
    toStatus: VerificationClaimStatus;
    previousVerifierId?: Types.ObjectId;
    verifierId?: Types.ObjectId;
    comments?: string;
    reason?: string;
    at: Date;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}

const historySchema = new Schema<VerificationClaim['history'][number]>(
  {
    action: {
      type: String,
      enum: ['SUBMITTED', 'ASSIGNED', 'REASSIGNED', 'STARTED', 'VERIFIED', 'REJECTED', 'RESUBMITTED'],
      required: true,
    },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fromStatus: {
      type: String,
      enum: ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMITTED'],
    },
    toStatus: {
      type: String,
      enum: ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMITTED'],
      required: true,
    },
    previousVerifierId: { type: Schema.Types.ObjectId, ref: 'User' },
    verifierId: { type: Schema.Types.ObjectId, ref: 'User' },
    comments: { type: String, maxlength: 4000 },
    reason: { type: String, maxlength: 2000 },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const verificationClaimSchema = new Schema<VerificationClaim>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    carbonAssessmentId: { type: Schema.Types.ObjectId, ref: 'CarbonAssessment', required: true },
    evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
    status: {
      type: String,
      enum: ['PENDING_ASSIGNMENT', 'ASSIGNED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'RESUBMITTED'],
      required: true,
      index: true,
    },
    cycle: { type: Number, required: true, min: 1, default: 1 },
    submittedAt: { type: Date, required: true, default: Date.now },
    assignedVerifierId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    assignedByAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    assignedAt: { type: Date },
    review: {
      verifierId: { type: Schema.Types.ObjectId, ref: 'User' },
      comments: { type: String, maxlength: 4000 },
      rejectionReason: { type: String, maxlength: 2000 },
      decidedAt: { type: Date },
    },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

verificationClaimSchema.index({ assignedVerifierId: 1, status: 1, updatedAt: -1 });
verificationClaimSchema.index({ supplierId: 1, updatedAt: -1 });

export const VerificationClaimModel = model<VerificationClaim>(
  'VerificationClaim',
  verificationClaimSchema,
);
