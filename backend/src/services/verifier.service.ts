import { Types } from 'mongoose';
import { randomBytes } from 'node:crypto';
import {
  ProductModel,
  ProductStatus,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  VerificationDecision,
  VerificationRecordModel,
} from '../models';
import { privateUploadDirectory } from '../config/uploads';
import path from 'node:path';
import { ensureAcceptedProductQr } from './qr.service';

const reviewableStatuses: ProductStatus[] = ['UNDER_REVIEW'];
const reviewQueueStatuses: ProductStatus[] = ['PENDING', 'UNDER_REVIEW'];
const submittedStatuses: ProductStatus[] = [
  'PENDING',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'REVISION_REQUIRED',
];

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

async function findSubmittedProduct(productId: string) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: submittedStatuses },
    verificationClaimId: { $exists: false },
  });
  if (!product) {
    throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Submitted product not found.');
  }
  return product;
}

function latestClaimDecision(claim: {
  status: string;
  decisionHistory?: Array<{ remarks?: string; decidedAt: Date }>;
}) {
  const lastDecision = claim.decisionHistory?.at(-1);
  return {
    decision: claim.status,
    remarks: lastDecision?.remarks,
    decidedAt: lastDecision?.decidedAt,
  };
}

export async function getVerifierDashboard() {
  const legacyOnly = { verificationClaimId: { $exists: false } };
  const [submitted, pending, underReview, accepted, rejected, revisionRequired, recentProducts] =
    await Promise.all([
      ProductModel.countDocuments({ ...legacyOnly, status: { $in: submittedStatuses } }),
      ProductModel.countDocuments({ ...legacyOnly, status: 'PENDING' }),
      ProductModel.countDocuments({ ...legacyOnly, status: 'UNDER_REVIEW' }),
      ProductModel.countDocuments({ ...legacyOnly, status: 'ACCEPTED' }),
      ProductModel.countDocuments({ ...legacyOnly, status: 'REJECTED' }),
      ProductModel.countDocuments({ ...legacyOnly, status: 'REVISION_REQUIRED' }),
      ProductModel.find({ ...legacyOnly, status: { $in: submittedStatuses } })
        .sort({ submittedAt: -1, updatedAt: -1 })
        .limit(8)
        .select('name category status submittedAt updatedAt supplierId')
        .lean(),
    ]);

  const supplierIds = [...new Set(recentProducts.map((product) => product.supplierId.toString()))];
  const suppliers = await UserModel.find({ _id: { $in: supplierIds } })
    .select('fullName companyName')
    .lean();
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));

  return {
    counts: {
      totalSubmitted: submitted,
      pendingReviews: pending,
      underReview,
      acceptedProducts: accepted,
      rejectedProducts: rejected,
      revisionRequired,
    },
    recentProducts: recentProducts.map((product) => {
      const supplier = supplierById.get(product.supplierId.toString());
      return {
        id: product._id.toString(),
        name: product.name,
        category: product.category,
        status: product.status,
        submittedAt: product.submittedAt,
        supplier: supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
      };
    }),
  };
}

export async function listVerifierProducts(status?: ProductStatus | 'REVIEW_QUEUE') {
  const statusFilter = status === 'REVIEW_QUEUE'
    ? { status: { $in: reviewQueueStatuses } }
    : status
      ? { status }
      : { status: { $in: submittedStatuses } };
  const filter = { ...statusFilter, verificationClaimId: { $exists: false } };
  const products = await ProductModel.find(filter)
    .sort({ submittedAt: -1, updatedAt: -1 })
    .limit(300)
    .lean();
  const supplierIds = [...new Set(products.map((product) => product.supplierId.toString()))];
  const suppliers = await UserModel.find({ _id: { $in: supplierIds } })
    .select('fullName companyName email')
    .lean();
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));
  return products.map((product) => {
    const supplier = supplierById.get(product.supplierId.toString());
    return {
      id: product._id.toString(),
      name: product.name,
      category: product.category,
      status: product.status,
      submittedAt: product.submittedAt,
      updatedAt: product.updatedAt,
      supplier: supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
    };
  });
}

export async function startProductReview(productId: string) {
  const product = await ProductModel.findOneAndUpdate(
    { _id: productId, status: 'PENDING', verificationClaimId: { $exists: false } },
    { $set: { status: 'UNDER_REVIEW' } },
    { new: true, runValidators: true },
  );
  if (product) return product;
  const alreadyStarted = await ProductModel.findOne({
    _id: productId,
    status: 'UNDER_REVIEW',
    verificationClaimId: { $exists: false },
  });
  if (alreadyStarted) return alreadyStarted;
  const existing = await ProductModel.findById(productId).select('_id');
  if (!existing) {
    throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Submitted product not found.');
  }
  throw serviceError(409, 'PRODUCT_NOT_REVIEWABLE', 'Only pending products can start a new review.');
}

export async function getVerifierProduct(productId: string) {
  let product = await findSubmittedProduct(productId);
  if (product.status === 'PENDING') {
    product = await startProductReview(productId);
  }

  const [supplier, profile, claims, documents, verificationRecords, qr] = await Promise.all([
    UserModel.findById(product.supplierId).select('fullName email companyName createdAt').lean(),
    SupplierCompanyProfileModel.findOne({ userId: product.supplierId }).lean(),
    SustainabilityClaimModel.find({ productId: product._id, supplierId: product.supplierId })
      .sort({ createdAt: 1 })
      .lean(),
    UploadedDocumentModel.find({ productId: product._id, supplierId: product.supplierId })
      .sort({ createdAt: -1 })
      .select('-storageKey')
      .lean(),
    VerificationRecordModel.find({ productId: product._id })
      .sort({ decidedAt: -1 })
      .select('decision remarks decidedAt verifierId')
      .lean(),
    product.status === 'ACCEPTED' ? ensureAcceptedProductQr(productId) : Promise.resolve(null),
  ]);
  if (!supplier) {
    throw serviceError(404, 'SUPPLIER_NOT_FOUND', 'Supplier account could not be found.');
  }
  const claimById = new Map(claims.map((claim) => [claim._id.toString(), claim]));

  return {
    id: product._id.toString(),
    name: product.name,
    description: product.description,
    category: product.category,
    brandName: product.brandName,
    specifications: product.specifications,
    manufacturingLocation: product.manufacturingLocation,
    materials: product.materials,
    manufacturingProcess: product.manufacturingProcess,
    productionDetails: product.productionDetails,
    imageDocumentId: product.imageDocumentId?.toString(),
    status: product.status,
    submittedAt: product.submittedAt,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    supplier: {
      id: supplier._id.toString(),
      name: profile?.contactPerson ?? supplier.fullName,
      email: profile?.contactEmail ?? supplier.email,
      companyName: profile?.companyName ?? supplier.companyName,
      registrationNumber: profile?.registrationNumber,
      description: profile?.description,
      businessCategory: profile?.businessCategory,
      address: profile?.address,
      contactPhone: profile?.contactPhone,
      website: profile?.website,
    },
    claims: claims.map((claim) => ({
      id: claim._id.toString(),
      title: claim.title,
      description: claim.description,
      category: claim.category,
      supportingExplanation: claim.supportingExplanation,
      requiresEvidence: claim.requiresEvidence,
      status: claim.status,
      decisionHistory: (claim.decisionHistory ?? []).map((decision) => ({
        verifierId: decision.verifierId.toString(),
        decision: decision.decision,
        remarks: decision.remarks,
        decidedAt: decision.decidedAt,
      })),
      evidence: documents
        .filter((document) => document.claimId?.toString() === claim._id.toString())
        .map((document) => ({
          id: document._id.toString(),
          fileName: document.fileName,
          contentType: document.contentType,
          size: document.size,
          category: document.category,
          createdAt: document.createdAt,
        })),
    })),
    documents: documents.map((document) => ({
      id: document._id.toString(),
      fileName: document.fileName,
      contentType: document.contentType,
      size: document.size,
      category: document.category,
      kind: document.kind,
      claimId: document.claimId?.toString(),
      createdAt: document.createdAt,
      claimTitle: document.claimId ? claimById.get(document.claimId.toString())?.title : undefined,
    })),
    priorDecisions: verificationRecords.map((record) => ({
      id: record._id.toString(),
      decision: record.decision,
      remarks: record.remarks,
      decidedAt: record.decidedAt,
      verifierId: record.verifierId.toString(),
    })),
    qr,
  };
}

export async function decideClaim(
  productId: string,
  claimId: string,
  verifierId: string,
  decision: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION',
  remarks?: string,
) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: reviewableStatuses },
    verificationClaimId: { $exists: false },
  }).select('_id supplierId');
  if (!product) {
    throw serviceError(409, 'PRODUCT_NOT_REVIEWABLE', 'Product is not currently available for claim decisions.');
  }

  const claim = await SustainabilityClaimModel.findOneAndUpdate(
    {
      _id: claimId,
      productId,
      supplierId: product.supplierId,
      status: 'PENDING',
    },
    {
      $set: { status: decision },
      $push: {
        decisionHistory: {
          verifierId,
          decision,
          ...(remarks ? { remarks } : {}),
          decidedAt: new Date(),
        },
      },
    },
    { new: true, runValidators: true },
  );
  if (!claim) {
    throw serviceError(
      409,
      'CLAIM_ALREADY_DECIDED',
      'Claim is no longer pending. A new decision requires supplier resubmission after revision.',
    );
  }
  return {
    id: claim._id.toString(),
    status: claim.status,
    decision: claim.decisionHistory?.at(-1)?.decision,
    remarks: claim.decisionHistory?.at(-1)?.remarks,
    decidedAt: claim.decisionHistory?.at(-1)?.decidedAt,
  };
}

export async function decideProduct(
  productId: string,
  verifierId: string,
  decision: VerificationDecision,
  remarks?: string,
) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: reviewableStatuses },
    verificationClaimId: { $exists: false },
  }).select('_id supplierId name status');
  if (!product) {
    throw serviceError(409, 'PRODUCT_NOT_REVIEWABLE', 'Product has already been decided or is not in review.');
  }

  const claims = await SustainabilityClaimModel.find({
    productId,
    supplierId: product.supplierId,
  })
    .select('_id title status decisionHistory')
    .lean();
  if (claims.length === 0) {
    throw serviceError(409, 'CLAIMS_NOT_REVIEWED', 'A product without sustainability claims cannot receive a final decision.');
  }
  if (decision !== 'REVISION_REQUIRED' && claims.some((claim) => claim.status === 'PENDING')) {
    throw serviceError(409, 'CLAIMS_NOT_REVIEWED', 'Review every sustainability claim before accepting or rejecting the product.');
  }
  if (decision === 'ACCEPTED' && claims.some((claim) => claim.status !== 'ACCEPTED')) {
    throw serviceError(409, 'CLAIMS_NOT_ACCEPTED', 'Every sustainability claim must be accepted before accepting the product.');
  }

  const [supplierProfile, supplierUser] = await Promise.all([
    SupplierCompanyProfileModel.findOne({ userId: product.supplierId }).select('companyName').lean(),
    UserModel.findById(product.supplierId).select('companyName fullName').lean(),
  ]);
  const decidedAt = new Date();
  const qrPublicId = decision === 'ACCEPTED' ? randomBytes(24).toString('base64url') : undefined;
  const record = await VerificationRecordModel.create({
    productId,
    productName: product.name,
    supplierId: product.supplierId,
    supplierName: supplierProfile?.companyName ?? supplierUser?.companyName ?? supplierUser?.fullName ?? 'Supplier unavailable',
    verifierId,
    decision,
    claimDecisions: claims.map((claim) => {
      const latest = claim.decisionHistory?.at(-1);
      return {
        claimId: claim._id,
        claimTitle: claim.title,
        decision: claim.status,
        ...(latest?.remarks ? { remarks: latest.remarks } : {}),
        ...(latest?.decidedAt ? { decidedAt: latest.decidedAt } : {}),
      };
    }),
    ...(remarks ? { remarks } : {}),
    decidedAt,
  });
  let updatedProduct;
  try {
    updatedProduct = await ProductModel.findOneAndUpdate(
      { _id: productId, status: { $in: reviewableStatuses }, verificationClaimId: { $exists: false } },
      {
        $set: {
          status: decision,
          ...(qrPublicId ? { qrPublicId, qrGeneratedAt: decidedAt } : {}),
        },
        $push: { verificationHistory: record._id },
      },
      { new: true, runValidators: true },
    );
  } catch (error) {
    await VerificationRecordModel.deleteOne({ _id: record._id });
    throw error;
  }
  if (!updatedProduct) {
    await VerificationRecordModel.deleteOne({ _id: record._id });
    throw serviceError(409, 'PRODUCT_ALREADY_DECIDED', 'Another verifier has already decided this product.');
  }

  return {
    product: {
      id: updatedProduct._id.toString(),
      status: updatedProduct.status,
      name: updatedProduct.name,
    },
    record: {
      id: record._id.toString(),
      decision: record.decision,
      remarks: record.remarks,
      decidedAt: record.decidedAt,
    },
  };
}

export async function listVerificationHistory(verifierId: string) {
  const records = await VerificationRecordModel.find({ verifierId })
    .sort({ decidedAt: -1 })
    .limit(300)
    .lean();
  const verifierIds = [...new Set(records.map((record) => record.verifierId.toString()))];
  const supplierIds = [...new Set(records.map((record) => record.supplierId.toString()))];
  const [verifiers, suppliers] = await Promise.all([
    UserModel.find({ _id: { $in: verifierIds } }).select('fullName email').lean(),
    UserModel.find({ _id: { $in: supplierIds } })
    .select('fullName companyName')
      .lean(),
  ]);
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));
  const verifierById = new Map(verifiers.map((verifier) => [verifier._id.toString(), verifier]));
  return records.map((record) => {
    const supplier = supplierById.get(record.supplierId.toString());
    const verifier = verifierById.get(record.verifierId.toString());
    return {
      id: record._id.toString(),
      productId: record.productId.toString(),
      productName: record.productName,
      supplier: record.supplierName ?? supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
      verifier: verifier?.fullName ?? verifier?.email ?? 'Verifier unavailable',
      claimDecisions: record.claimDecisions.map((claimDecision) => ({
        claimId: claimDecision.claimId.toString(),
        claimTitle: claimDecision.claimTitle,
        decision: claimDecision.decision,
        remarks: claimDecision.remarks,
        decidedAt: claimDecision.decidedAt,
      })),
      decision: record.decision,
      remarks: record.remarks,
      decidedAt: record.decidedAt,
    };
  });
}

export async function getVerificationHistory(verifierId: string, recordId: string) {
  const record = await VerificationRecordModel.findOne({ _id: recordId, verifierId }).lean();
  if (!record) {
    throw serviceError(404, 'VERIFICATION_RECORD_NOT_FOUND', 'Verification history record not found.');
  }
  const [product, verifier] = await Promise.all([
    ProductModel.findById(record.productId).select('name supplierId status').lean(),
    UserModel.findById(record.verifierId).select('fullName email').lean(),
  ]);
  if (!product) {
    throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product associated with this decision was not found.');
  }
  const [supplier, claims] = await Promise.all([
    UserModel.findById(product.supplierId).select('fullName companyName').lean(),
    SustainabilityClaimModel.find({
      _id: { $in: record.claimDecisions.map((claim) => claim.claimId) },
    })
      .select('title')
      .lean(),
  ]);
  const claimById = new Map(claims.map((claim) => [claim._id.toString(), claim]));
  return {
    id: record._id.toString(),
    productId: record.productId.toString(),
    productName: record.productName,
    productStatus: record.decision,
    supplier: record.supplierName ?? supplier?.companyName ?? supplier?.fullName ?? 'Supplier unavailable',
    verifier: verifier?.fullName ?? verifier?.email ?? 'Verifier unavailable',
    claimDecisions: record.claimDecisions.map((claimDecision) => ({
      claimId: claimDecision.claimId.toString(),
      claimTitle: claimDecision.claimTitle ?? claimById.get(claimDecision.claimId.toString())?.title ?? 'Claim unavailable',
      decision: claimDecision.decision,
      remarks: claimDecision.remarks,
      decidedAt: claimDecision.decidedAt,
    })),
    decision: record.decision,
    remarks: record.remarks,
    decidedAt: record.decidedAt,
  };
}

export async function getVerifierDocument(documentId: string) {
  const document = await UploadedDocumentModel.findById(documentId).select('-supplierId');
  if (!document) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
  }
  const product = await ProductModel.findOne({
    _id: document.productId,
    status: { $in: submittedStatuses },
    verificationClaimId: { $exists: false },
  }).select('_id');
  if (!product) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document is not available for verification.');
  }
  return {
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
    fileName: document.fileName,
    contentType: document.contentType,
  };
}

export function isVerifierProductStatus(value: string): value is ProductStatus {
  return submittedStatuses.includes(value as ProductStatus);
}

export function isVerifierDecision(value: string): value is VerificationDecision {
  return ['ACCEPTED', 'REJECTED', 'REVISION_REQUIRED'].includes(value);
}

export function isClaimDecision(
  value: string,
): value is 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVISION' {
  return ['ACCEPTED', 'REJECTED', 'NEEDS_REVISION'].includes(value);
}

export function isValidId(value: string): boolean {
  return Types.ObjectId.isValid(value);
}
