import { model, Schema, Types } from 'mongoose';

export interface CarbonAssessmentDraft {
  productId: Types.ObjectId;
  supplierId: Types.ObjectId;
  data: Record<string, unknown>;
  updatedAt?: Date;
  createdAt?: Date;
}

const carbonAssessmentDraftSchema = new Schema<CarbonAssessmentDraft>({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, unique: true, index: true },
  supplierId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  data: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true });

export const CarbonAssessmentDraftModel = model<CarbonAssessmentDraft>(
  'CarbonAssessmentDraft',
  carbonAssessmentDraftSchema,
);
