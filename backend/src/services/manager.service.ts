import path from 'node:path';
import { CarbonAssessmentModel, ProductModel, ProductStatus, SupplierCompanyProfileModel, SustainabilityClaimModel, UploadedDocumentModel, UserModel, VerificationRecordModel } from '../models';
import { privateUploadDirectory } from '../config/uploads';
import { ensureAcceptedProductQr } from './qr.service';

const visibleStatuses: ProductStatus[] = [
  'PENDING',
  'UNDER_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'REVISION_REQUIRED',
];

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function productFilter(status?: ProductStatus) {
  return status ? { status } : { status: { $in: visibleStatuses } };
}

export async function getManagerDashboard() {
  const [total, accepted, rejected, pending, underReview, revisionRequired, recentProducts] =
    await Promise.all([
      ProductModel.countDocuments({ status: { $in: visibleStatuses } }),
      ProductModel.countDocuments({ status: 'ACCEPTED' }),
      ProductModel.countDocuments({ status: 'REJECTED' }),
      ProductModel.countDocuments({ status: 'PENDING' }),
      ProductModel.countDocuments({ status: 'UNDER_REVIEW' }),
      ProductModel.countDocuments({ status: 'REVISION_REQUIRED' }),
      ProductModel.find({ status: { $in: visibleStatuses } })
        .sort({ updatedAt: -1 })
        .limit(8)
        .select('name category status submittedAt updatedAt supplierId')
        .lean(),
    ]);

  const suppliers = await UserModel.find({
    _id: { $in: [...new Set(recentProducts.map((product) => product.supplierId.toString()))] },
  })
    .select('fullName companyName')
    .lean();
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));

  return {
    counts: { totalProducts: total, accepted, rejected, pending, underReview, revisionRequired },
    recentlyUpdated: recentProducts.map((product) => {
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
    }),
  };
}

export async function listManagerProducts(status?: ProductStatus) {
  const products = await ProductModel.find(productFilter(status))
    .sort({ updatedAt: -1 })
    .limit(500)
    .lean();
  const suppliers = await UserModel.find({
    _id: { $in: [...new Set(products.map((product) => product.supplierId.toString()))] },
  })
    .select('fullName companyName')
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

export async function getManagerProduct(productId: string) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: { $in: visibleStatuses },
  }).lean();
  if (!product) {
    throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product is not available in the product catalogue.');
  }

  const [supplier, profile, claims, documents, records, qr, carbonAssessment] = await Promise.all([
    UserModel.findById(product.supplierId).select('fullName email companyName').lean(),
    SupplierCompanyProfileModel.findOne({ userId: product.supplierId }).lean(),
    SustainabilityClaimModel.find({ productId: product._id, supplierId: product.supplierId })
      .sort({ createdAt: 1 })
      .lean(),
    UploadedDocumentModel.find({ productId: product._id, supplierId: product.supplierId })
      .sort({ createdAt: -1 })
      .select('-storageKey')
      .lean(),
    VerificationRecordModel.find({ productId: product._id }).sort({ decidedAt: -1 }).lean(),
    product.status === 'ACCEPTED' ? ensureAcceptedProductQr(productId) : Promise.resolve(null),
    product.carbonAssessmentId
      ? CarbonAssessmentModel.findOne({
          _id: product.carbonAssessmentId,
          productId: product._id,
          supplierId: product.supplierId,
        })
          .select('productionBatchId reportingPeriodStart reportingPeriodEnd productionQuantity productionUnit manufacturingLocation review.status')
          .lean()
      : Promise.resolve(null),
  ]);
  if (!supplier) {
    throw serviceError(404, 'SUPPLIER_NOT_FOUND', 'Supplier account could not be found.');
  }

  const verifierIds = new Set<string>();
  for (const claim of claims) {
    for (const decision of claim.decisionHistory ?? []) verifierIds.add(decision.verifierId.toString());
  }
  for (const record of records) verifierIds.add(record.verifierId.toString());
  const verifiers = await UserModel.find({ _id: { $in: [...verifierIds] } })
    .select('fullName email')
    .lean();
  const verifierById = new Map(verifiers.map((verifier) => [verifier._id.toString(), verifier]));
  const claimsById = new Map(claims.map((claim) => [claim._id.toString(), claim]));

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
        verifier: verifierById.get(decision.verifierId.toString())?.fullName ??
          verifierById.get(decision.verifierId.toString())?.email ?? 'Verifier unavailable',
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
      claimTitle: document.claimId
        ? claimsById.get(document.claimId.toString())?.title
        : undefined,
      createdAt: document.createdAt,
    })),
    verificationHistory: records.map((record) => ({
      id: record._id.toString(),
      decision: record.decision,
      remarks: record.remarks,
      decidedAt: record.decidedAt,
      verifier: verifierById.get(record.verifierId.toString())?.fullName ??
        verifierById.get(record.verifierId.toString())?.email ?? 'Verifier unavailable',
      claimDecisions: record.claimDecisions.map((decision) => ({
        claimId: decision.claimId.toString(),
        claimTitle: decision.claimTitle,
        decision: decision.decision,
        remarks: decision.remarks,
        decidedAt: decision.decidedAt,
      })),
    })),
    carbonAssessment: carbonAssessment ? {
      status: carbonAssessment.review.status,
      productionBatchId: carbonAssessment.productionBatchId,
      reportingPeriodStart: carbonAssessment.reportingPeriodStart,
      reportingPeriodEnd: carbonAssessment.reportingPeriodEnd,
      productionQuantity: carbonAssessment.productionQuantity,
      productionUnit: carbonAssessment.productionUnit,
      manufacturingLocation: carbonAssessment.manufacturingLocation,
    } : null,
    qr,
  };
}

export async function getManagerDocument(documentId: string) {
  const document = await UploadedDocumentModel.findById(documentId)
    .select('productId supplierId storageKey fileName contentType');
  if (!document) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
  }
  const product = await ProductModel.findOne({
    _id: document.productId,
    supplierId: document.supplierId,
    status: { $in: visibleStatuses },
  }).select('_id');
  if (!product) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document is not available in the product catalogue.');
  }
  return {
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
    fileName: document.fileName,
    contentType: document.contentType,
  };
}

export function isManagerProductStatus(value: string): value is ProductStatus {
  return visibleStatuses.includes(value as ProductStatus);
}
