import { Types } from 'mongoose';
import {
  CarbonAssessment,
  CarbonAssessmentModel,
  CarbonAssessmentDraftModel,
  CarbonReviewStatus,
  ProductModel,
  UploadedDocumentModel,
} from '../models';

export type CarbonAssessmentInput = Omit<CarbonAssessment,
  '_id' | 'productId' | 'supplierId' | 'review' | 'createdAt' | 'updatedAt'>;

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function evidenceIds(assessment: CarbonAssessmentInput): Types.ObjectId[] {
  return [
    ...assessment.electricity.evidenceDocumentIds,
    ...assessment.fuels.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.materials.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.transportation.flatMap((item) => item.evidenceDocumentIds),
    ...assessment.waste.evidenceDocumentIds,
    ...assessment.water.evidenceDocumentIds,
  ];
}

function flattenAssessmentUpdate(
  value: unknown,
  path: string,
  set: Record<string, unknown>,
  unset: Record<string, 1>,
): void {
  if (value === undefined) {
    unset[path] = 1;
    return;
  }
  if (value instanceof Date || Array.isArray(value) || value === null ||
    typeof value !== 'object' || value instanceof Types.ObjectId) {
    set[path] = value;
    return;
  }
  for (const [key, nestedValue] of Object.entries(value)) {
    flattenAssessmentUpdate(nestedValue, path ? `${path}.${key}` : key, set, unset);
  }
}

async function validateEvidence(
  assessment: CarbonAssessmentInput,
  productId: string,
  supplierId: string,
): Promise<void> {
  const ids = [...new Set(evidenceIds(assessment).map((id) => id.toString()))];
  if (!ids.length) return;
  const count = await UploadedDocumentModel.countDocuments({
    _id: { $in: ids },
    productId,
    supplierId,
    kind: 'EVIDENCE',
  });
  if (count !== ids.length) {
    throw serviceError(400, 'INVALID_CARBON_EVIDENCE', 'Evidence must reference documents uploaded to this product.');
  }
}

function draftEvidenceIds(data: Record<string, unknown>): string[] {
  const ids: string[] = [];
  const read = (section: unknown) => {
    if (section && typeof section === 'object' && !Array.isArray(section)) {
      const evidence = (section as Record<string, unknown>)['evidenceDocumentIds'];
      if (Array.isArray(evidence)) {
        for (const id of evidence) if (typeof id === 'string') ids.push(id);
      }
    }
  };
  read(data['electricity']);
  read(data['waste']);
  read(data['water']);
  for (const row of ['fuels', 'materials', 'transportation']) {
    const items = data[row];
    if (Array.isArray(items)) items.forEach(read);
  }
  return ids;
}

export async function saveCarbonAssessmentDraft(
  supplierId: string,
  productId: string,
  data: Record<string, unknown>,
) {
  const product = await ProductModel.findOne({ _id: productId, supplierId });
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  const previous = await CarbonAssessmentModel.findOne({ productId, supplierId }).lean();
  const revisionRequested = product.status === 'ACCEPTED' && previous?.review.status === 'REVISION_REQUIRED';
  if (product.status !== 'DRAFT' && product.status !== 'REVISION_REQUIRED' && !revisionRequested) {
    throw serviceError(409, 'PRODUCT_NOT_EDITABLE', 'Assessment details can be changed only while the product is a draft, revisions are requested, or the verifier has requested assessment revisions.');
  }
  const ids = [...new Set(draftEvidenceIds(data))];
  if (ids.length) {
    const count = await UploadedDocumentModel.countDocuments({
      _id: { $in: ids },
      productId,
      supplierId,
      kind: 'EVIDENCE',
    });
    if (count !== ids.length) {
      throw serviceError(400, 'INVALID_CARBON_EVIDENCE', 'Evidence must reference documents uploaded to this product.');
    }
  }
  return CarbonAssessmentDraftModel.findOneAndUpdate(
    { productId, supplierId },
    { $set: { data, productId, supplierId } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
}

export async function saveCarbonAssessment(
  supplierId: string,
  productId: string,
  input: CarbonAssessmentInput,
) {
  const product = await ProductModel.findOne({ _id: productId, supplierId });
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  const previous = await CarbonAssessmentModel.findOne({ productId, supplierId }).lean();
  const carbonRevisionRequested = product.status === 'ACCEPTED' && previous?.review.status === 'REVISION_REQUIRED';
  if (product.status !== 'DRAFT' && product.status !== 'REVISION_REQUIRED' && !carbonRevisionRequested) {
    throw serviceError(409, 'PRODUCT_NOT_EDITABLE', 'Assessment details can be changed only while the product is a draft, revisions are requested, or the verifier has requested assessment revisions.');
  }
  await validateEvidence(input, productId, supplierId);
  const ids = [...new Set(evidenceIds(input).map((id) => id.toString()))];
  const previousEvidenceDocuments = ids.length
    ? await UploadedDocumentModel.find({ _id: { $in: ids }, productId, supplierId })
        .select('_id carbonAssessmentId')
        .lean()
    : [];

  const set: Record<string, unknown> = {
    productId: new Types.ObjectId(productId),
    supplierId: new Types.ObjectId(supplierId),
    'review.status': 'PENDING_REVIEW',
  };
  const unset: Record<string, 1> = {
    'review.verifierId': 1,
    'review.remarks': 1,
    'review.decidedAt': 1,
  };
  flattenAssessmentUpdate(input, '', set, unset);
  const savedAssessment = await CarbonAssessmentModel.findOneAndUpdate(
    { productId, supplierId },
    {
      $set: set,
      $unset: unset,
      $setOnInsert: { 'review.history': [] },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  if (!savedAssessment) {
    throw serviceError(500, 'CARBON_ASSESSMENT_SAVE_FAILED', 'Carbon assessment could not be saved.');
  }

  try {
    const attachedProduct = await ProductModel.findOneAndUpdate(
      { _id: productId, supplierId },
      { $set: { carbonAssessmentId: savedAssessment._id } },
      { new: true },
    ).select('_id supplierId carbonAssessmentId').lean();
    if (!attachedProduct || !attachedProduct.carbonAssessmentId?.equals(savedAssessment._id)) {
      throw serviceError(500, 'CARBON_ASSESSMENT_ATTACH_FAILED', 'The assessment could not be attached to the selected product.');
    }

    if (ids.length) {
      await UploadedDocumentModel.updateMany(
        { _id: { $in: ids }, productId, supplierId },
        { $set: { carbonAssessmentId: savedAssessment._id } },
      );
    }
    await CarbonAssessmentDraftModel.deleteOne({ productId, supplierId });
  } catch (error) {
    try {
      if (previous) {
        await CarbonAssessmentModel.collection.replaceOne({ _id: previous._id }, previous);
      } else {
        await CarbonAssessmentModel.deleteOne({ _id: savedAssessment._id, productId, supplierId });
      }
      await ProductModel.updateOne(
        { _id: productId, supplierId, carbonAssessmentId: savedAssessment._id },
        product.carbonAssessmentId
          ? { $set: { carbonAssessmentId: product.carbonAssessmentId } }
          : { $unset: { carbonAssessmentId: 1 as const } },
      );
      if (previousEvidenceDocuments.length) {
        await UploadedDocumentModel.bulkWrite(previousEvidenceDocuments.map((document) => ({
          updateOne: {
            filter: { _id: document._id, productId, supplierId },
            update: document.carbonAssessmentId
              ? { $set: { carbonAssessmentId: document.carbonAssessmentId } }
              : { $unset: { carbonAssessmentId: 1 as const } },
          },
        })));
      }
    } catch (rollbackError) {
      throw Object.assign(
        serviceError(500, 'CARBON_ASSESSMENT_ROLLBACK_FAILED', 'Saving or attaching the assessment failed, and automatic rollback was incomplete. Contact support before retrying.'),
        { cause: rollbackError },
      );
    }
    throw error;
  }
  return savedAssessment;
}

export async function getSupplierCarbonAssessment(supplierId: string, productId: string) {
  const product = await ProductModel.findOne({ _id: productId, supplierId })
    .select('_id supplierId carbonAssessmentId')
    .lean();
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');

  const assessment = (product.carbonAssessmentId
    ? await CarbonAssessmentModel.findOne({
      _id: product.carbonAssessmentId,
      supplierId,
      productId,
    }).lean()
    : null) ?? await CarbonAssessmentModel.findOne({ supplierId, productId }).lean();
  if (!assessment) {
    const draft = await CarbonAssessmentDraftModel.findOne({ supplierId, productId }).lean();
    return { assessment: null, draft: draft?.data ?? null };
  }

  if (!product.carbonAssessmentId?.equals(assessment._id)) {
    const updated = await ProductModel.updateOne(
      { _id: productId, supplierId },
      { $set: { carbonAssessmentId: assessment._id } },
    );
    if (updated.matchedCount !== 1) {
      throw serviceError(409, 'CARBON_ASSESSMENT_ATTACH_FAILED', 'The saved assessment could not be attached to this product.');
    }
  }
  const draft = await CarbonAssessmentDraftModel.findOne({ supplierId, productId }).lean();
  return { assessment, draft: draft?.data ?? null };
}

export async function getVerifierCarbonAssessment(productId: string) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: ['PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'] },
    verificationClaimId: { $exists: false },
  }).select('_id supplierId carbonAssessmentId').lean();
  if (!product) throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Submitted product not found.');

  const assessment = (product.carbonAssessmentId
    ? await CarbonAssessmentModel.findOne({
      _id: product.carbonAssessmentId,
      productId,
      supplierId: product.supplierId,
    }).lean()
    : null) ?? await CarbonAssessmentModel.findOne({ productId, supplierId: product.supplierId }).lean();
  if (!assessment) return null;
  return assessment;
}

export async function decideCarbonAssessment(
  productId: string,
  verifierId: string,
  status: Exclude<CarbonReviewStatus, 'PENDING_REVIEW'>,
  remarks: string,
) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: ['PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'] },
    verificationClaimId: { $exists: false },
  }).select('_id supplierId carbonAssessmentId').lean();
  if (!product) throw serviceError(409, 'PRODUCT_NOT_SUBMITTED', 'Only submitted products can receive assessment decisions.');

  const assessment = await CarbonAssessmentModel.findOne({
    _id: product.carbonAssessmentId,
    productId,
    supplierId: product.supplierId,
  });
  if (!assessment) throw serviceError(404, 'CARBON_ASSESSMENT_NOT_FOUND', 'The product-linked carbon assessment was not found.');
  if (status !== 'ACCEPTED' && !remarks.trim()) {
    throw serviceError(400, 'REMARKS_REQUIRED', 'Remarks are required for revision or rejection decisions.');
  }

  const decidedAt = new Date();
  assessment.review.status = status;
  assessment.review.verifierId = new Types.ObjectId(verifierId);
  assessment.review.remarks = remarks.trim();
  assessment.review.decidedAt = decidedAt;
  assessment.review.history.push({
    verifierId: new Types.ObjectId(verifierId),
    status,
    remarks: remarks.trim(),
    decidedAt,
  });
  await assessment.save();
  return assessment.toObject();
}
