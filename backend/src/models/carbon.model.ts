import { model, Schema, Types } from 'mongoose';

export type CarbonReviewStatus = 'PENDING_REVIEW' | 'ACCEPTED' | 'REVISION_REQUIRED' | 'REJECTED';

export interface CarbonEvidenceActivity {
  key?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  evidenceDocumentIds: Types.ObjectId[];
}

export interface CarbonAssessment {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  supplierId: Types.ObjectId;
  productionBatchId?: string;
  reportingPeriodStart?: Date;
  reportingPeriodEnd?: Date;
  productionQuantity?: number;
  productionUnit?: string;
  batchSize?: number;
  manufacturingLocation?: string;
  electricity: {
    quantityKwh?: number;
    source?: 'GRID' | 'RENEWABLE' | 'MIXED';
    renewablePercentage?: number;
    evidenceDocumentIds: Types.ObjectId[];
  };
  fuels: CarbonEvidenceActivity[];
  materials: Array<CarbonEvidenceActivity & { recycledPercentage?: number; supplier?: string }>;
  transportation: Array<{
    mode?: 'ROAD' | 'RAIL' | 'AIR' | 'SEA';
    vehicleType?: string;
    origin?: string;
    destination?: string;
    distanceKm?: number;
    cargoTonnes?: number;
    trips?: number;
    evidenceDocumentIds: Types.ObjectId[];
  }>;
  waste: {
    generatedQuantity?: number;
    unit?: string;
    recycledQuantity?: number;
    landfilledQuantity?: number;
    incineratedQuantity?: number;
    otherDisposalQuantity?: number;
    otherDisposalMethod?: string;
    evidenceDocumentIds: Types.ObjectId[];
  };
  water: {
    quantity?: number;
    unit?: 'L' | 'm3';
    source?: string;
    wastewaterTreatment?: string;
    wastewaterQuantity?: number;
    evidenceDocumentIds: Types.ObjectId[];
  };
  review: {
    status: CarbonReviewStatus;
    verifierId?: Types.ObjectId;
    remarks?: string;
    decidedAt?: Date;
    history: Array<{
      verifierId: Types.ObjectId;
      status: Exclude<CarbonReviewStatus, 'PENDING_REVIEW'>;
      remarks: string;
      decidedAt: Date;
    }>;
  };
  createdAt?: Date;
  updatedAt?: Date;
}

const evidenceActivitySchema = new Schema<CarbonEvidenceActivity>({
  key: { type: String, trim: true, maxlength: 120 },
  category: { type: String, trim: true, maxlength: 120 },
  quantity: { type: Number, min: 0 },
  unit: { type: String, trim: true, maxlength: 40 },
  evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
}, { _id: true });

const reviewHistorySchema = new Schema({
  verifierId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['ACCEPTED', 'REVISION_REQUIRED', 'REJECTED'], required: true },
  remarks: { type: String, maxlength: 4000 },
  decidedAt: { type: Date, required: true },
}, { _id: false });

const carbonAssessmentSchema = new Schema<CarbonAssessment>({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, unique: true, index: true },
  supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  productionBatchId: { type: String, trim: true, maxlength: 120 },
  reportingPeriodStart: { type: Date },
  reportingPeriodEnd: { type: Date },
  productionQuantity: { type: Number, min: 0 },
  productionUnit: { type: String, trim: true, maxlength: 40 },
  batchSize: { type: Number, min: 0 },
  manufacturingLocation: { type: String, trim: true, maxlength: 200 },
  electricity: {
    quantityKwh: { type: Number, min: 0 },
    source: { type: String, enum: ['GRID', 'RENEWABLE', 'MIXED'] },
    renewablePercentage: { type: Number, min: 0, max: 100 },
    evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
  },
  fuels: { type: [evidenceActivitySchema], default: [] },
  materials: {
    type: [new Schema({
      key: { type: String, trim: true, maxlength: 120 },
      category: { type: String, trim: true, maxlength: 120 },
      quantity: { type: Number, min: 0 },
      unit: { type: String, trim: true, maxlength: 40 },
      recycledPercentage: { type: Number, min: 0, max: 100 },
      supplier: { type: String, maxlength: 160 },
      evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
    }, { _id: true })],
    default: [],
  },
  transportation: {
    type: [new Schema({
      mode: { type: String, enum: ['ROAD', 'RAIL', 'AIR', 'SEA'] },
      vehicleType: { type: String, maxlength: 120 },
      origin: { type: String, maxlength: 200 },
      destination: { type: String, maxlength: 200 },
      distanceKm: { type: Number, min: 0 },
      cargoTonnes: { type: Number, min: 0 },
      trips: { type: Number, min: 0 },
      evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
    }, { _id: true })],
    default: [],
  },
  waste: {
    generatedQuantity: { type: Number, min: 0 },
    unit: { type: String, trim: true, maxlength: 40 },
    recycledQuantity: { type: Number, min: 0 },
    landfilledQuantity: { type: Number, min: 0 },
    incineratedQuantity: { type: Number, min: 0 },
    otherDisposalQuantity: { type: Number, min: 0 },
    otherDisposalMethod: { type: String, maxlength: 120 },
    evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
  },
  water: {
    quantity: { type: Number, min: 0 },
    unit: { type: String, enum: ['L', 'm3'] },
    source: { type: String, maxlength: 120 },
    wastewaterTreatment: { type: String, maxlength: 200 },
    wastewaterQuantity: { type: Number, min: 0 },
    evidenceDocumentIds: [{ type: Schema.Types.ObjectId, ref: 'UploadedDocument' }],
  },
  review: {
    status: { type: String, enum: ['PENDING_REVIEW', 'ACCEPTED', 'REVISION_REQUIRED', 'REJECTED'], default: 'PENDING_REVIEW', required: true },
    verifierId: { type: Schema.Types.ObjectId, ref: 'User' },
    remarks: { type: String, maxlength: 4000 },
    decidedAt: { type: Date },
    history: { type: [reviewHistorySchema], default: [] },
  },
}, { timestamps: true });

export const CarbonAssessmentModel = model<CarbonAssessment>('CarbonAssessment', carbonAssessmentSchema);
