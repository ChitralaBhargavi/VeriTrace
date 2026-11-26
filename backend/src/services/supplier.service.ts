import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Types } from 'mongoose';
import {
  AccountStatus,
  CarbonAssessmentModel,
  ProductModel,
  ProductStatus,
  SupplierCompanyProfileModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  VerificationRecordModel,
} from '../models';
import { allowedUploadTypes, privateUploadDirectory } from '../config/uploads';
import { ensureAcceptedProductQr } from './qr.service';

const editableProductStatuses: ProductStatus[] = ['DRAFT', 'REVISION_REQUIRED'];

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function assertEditable(status: ProductStatus): void {
  if (!editableProductStatuses.includes(status)) {
    throw serviceError(409, 'PRODUCT_NOT_EDITABLE', 'Only draft or revision-required products can be changed.');
  }
}

async function getOwnedProduct(userId: string, productId: string) {
  const product = await ProductModel.findOne({ _id: productId, supplierId: userId });
  if (!product) {
    throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  }
  return product;
}

function extensionFor(file: Express.Multer.File): string {
  const extensions = allowedUploadTypes.get(file.mimetype);
  const actualExtension = path.extname(file.originalname).toLowerCase();
  if (!extensions || !extensions.includes(actualExtension)) {
    throw serviceError(400, 'UNSUPPORTED_FILE_TYPE', 'Only PDF, JPG, JPEG and PNG files are supported.');
  }
  return actualExtension;
}

function verifyFileSignature(file: Express.Multer.File): void {
  const valid =
    (file.mimetype === 'application/pdf' &&
      file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') ||
    (file.mimetype === 'image/jpeg' &&
      file.buffer[0] === 0xff &&
      file.buffer[1] === 0xd8 &&
      file.buffer[2] === 0xff) ||
    (file.mimetype === 'image/png' &&
      file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));

  if (!valid) {
    throw serviceError(400, 'INVALID_FILE_CONTENT', 'The file content does not match its declared file type.');
  }
}

function safeFileName(fileName: string): string {
  return path
    .basename(fileName)
    .replace(/[^\w.-]+/g, '_')
    .slice(-120) || 'document';
}

function productSummary(product: {
  _id: Types.ObjectId;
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
  imageDocumentId?: Types.ObjectId;
  carbonAssessmentId?: Types.ObjectId;
  claimIds: Types.ObjectId[];
  documentIds: Types.ObjectId[];
  status: ProductStatus;
  submittedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    id: product._id.toString(),
    name: product.name,
    description: product.description,
    category: product.category,
    productCode: product.productCode,
    brandName: product.brandName,
    specifications: product.specifications,
    manufacturingLocation: product.manufacturingLocation,
    materials: product.materials,
    manufacturingProcess: product.manufacturingProcess,
    productionDetails: product.productionDetails,
    imageDocumentId: product.imageDocumentId?.toString(),
    carbonAssessmentId: product.carbonAssessmentId?.toString(),
    claimIds: product.claimIds.map((id) => id.toString()),
    documentIds: product.documentIds.map((id) => id.toString()),
    status: product.status,
    verifierRemarks: null,
    submittedAt: product.submittedAt,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

async function removeStoredDocument(documentId: string): Promise<void> {
  const document = await UploadedDocumentModel.findById(documentId);
  if (!document) {
    return;
  }
  await unlink(path.join(privateUploadDirectory, document.storageKey)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  });
  await UploadedDocumentModel.deleteOne({ _id: document._id });
}

export async function getCompanyProfile(userId: string) {
  return SupplierCompanyProfileModel.findOne({ userId }).lean();
}

export async function saveCompanyProfile(
  userId: string,
  input: {
    companyName: string;
    registrationNumber?: string;
    description: string;
    businessCategory: string;
    address: string;
    contactPerson: string;
    contactEmail: string;
    contactPhone: string;
    website?: string;
  },
) {
  const setFields = {
    ...input,
    userId,
    ...(input.registrationNumber ? { registrationNumber: input.registrationNumber } : {}),
    ...(input.website ? { website: input.website } : {}),
  };
  const unsetFields = {
    ...(!input.registrationNumber ? { registrationNumber: 1 } : {}),
    ...(!input.website ? { website: 1 } : {}),
  };
  const profile = await SupplierCompanyProfileModel.findOneAndUpdate(
    { userId },
    {
      $set: setFields,
      ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await UserModel.updateOne({ _id: userId, role: 'SUPPLIER' }, { $set: { companyName: profile.companyName } });
  return profile;
}

export async function getSupplierDashboard(userId: string) {
  const statuses: ProductStatus[] = [
    'DRAFT',
    'PENDING',
    'UNDER_REVIEW',
    'ACCEPTED',
    'REJECTED',
    'REVISION_REQUIRED',
  ];
  const counts = await Promise.all(
    statuses.map((status) => ProductModel.countDocuments({ supplierId: userId, status })),
  );
  const products = await ProductModel.find({ supplierId: userId })
    .sort({ updatedAt: -1 })
    .limit(6)
    .select('name category status createdAt updatedAt submittedAt')
    .lean();
  const recentProductIds = products.map((product) => product._id);
  const verificationRecords = await VerificationRecordModel.find({ productId: { $in: recentProductIds } })
    .sort({ decidedAt: -1 })
    .select('productId remarks decision decidedAt')
    .lean();
  const latestRemarks = new Map<string, string>();
  for (const record of verificationRecords) {
    const key = record.productId.toString();
    if (record.remarks && !latestRemarks.has(key)) {
      latestRemarks.set(key, record.remarks);
    }
  }

  return {
    counts: {
      totalProducts: counts.reduce((total, count) => total + count, 0),
      draftProducts: counts[0],
      pendingVerification: counts[1],
      underReview: counts[2],
      acceptedProducts: counts[3],
      rejectedProducts: counts[4],
      revisionRequired: counts[5],
    },
    recentProducts: products.map((product) => ({
      id: product._id.toString(),
      name: product.name,
      category: product.category,
      status: product.status,
      updatedAt: product.updatedAt,
      submittedAt: product.submittedAt,
      verifierRemarks: latestRemarks.get(product._id.toString()) ?? null,
    })),
  };
}

export async function listSupplierProducts(userId: string) {
  const products = await ProductModel.find({ supplierId: userId }).sort({ updatedAt: -1 }).lean();
  const productIds = products.map((product) => product._id);
  const verificationRecords = await VerificationRecordModel.find({ productId: { $in: productIds } })
    .sort({ decidedAt: -1 })
    .select('productId remarks decision decidedAt')
    .lean();
  const latestRemarks = new Map<string, string>();
  for (const record of verificationRecords) {
    const key = record.productId.toString();
    if (record.remarks && !latestRemarks.has(key)) {
      latestRemarks.set(key, record.remarks);
    }
  }
  return products.map((product) => ({
    id: product._id.toString(),
    name: product.name,
    description: product.description,
    category: product.category,
    productCode: product.productCode,
    brandName: product.brandName,
    specifications: product.specifications,
    manufacturingLocation: product.manufacturingLocation,
    materials: product.materials,
    manufacturingProcess: product.manufacturingProcess,
    productionDetails: product.productionDetails,
    carbonAssessmentId: product.carbonAssessmentId?.toString(),
    status: product.status,
    submittedAt: product.submittedAt,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    imageDocumentId: product.imageDocumentId?.toString(),
    claimIds: product.claimIds.map((id) => id.toString()),
    documentIds: product.documentIds.map((id) => id.toString()),
    verifierRemarks: latestRemarks.get(product._id.toString()) ?? null,
  }));
}

export async function getSupplierProduct(userId: string, productId: string) {
  const product = await getOwnedProduct(userId, productId);
  const [claims, documents, latestVerification, qr] = await Promise.all([
    SustainabilityClaimModel.find({ productId, supplierId: userId })
      .select('-supplierId -productId -evidenceDocumentIds')
      .lean(),
    UploadedDocumentModel.find({ productId, supplierId: userId })
      .select('-supplierId -productId -storageKey')
      .lean(),
    VerificationRecordModel.findOne({ productId })
      .sort({ decidedAt: -1 })
      .select('remarks decision decidedAt')
      .lean(),
    product.status === 'ACCEPTED' ? ensureAcceptedProductQr(productId) : Promise.resolve(null),
  ]);
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    category: product.category,
    productCode: product.productCode,
    imageDocumentId: product.imageDocumentId?.toString(),
    brandName: product.brandName,
    specifications: product.specifications,
    manufacturingLocation: product.manufacturingLocation,
    materials: product.materials,
    manufacturingProcess: product.manufacturingProcess,
    productionDetails: product.productionDetails,
    carbonAssessmentId: product.carbonAssessmentId?.toString(),
    status: product.status,
    submittedAt: product.submittedAt,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    claims: claims.map((claim) => ({
      id: claim._id.toString(),
      title: claim.title,
      description: claim.description,
      category: claim.category,
      supportingExplanation: claim.supportingExplanation,
      requiresEvidence: claim.requiresEvidence,
      status: claim.status,
      createdAt: claim.createdAt,
    })),
    documents: documents.map((document) => ({
      id: document._id.toString(),
      fileName: document.fileName,
      contentType: document.contentType,
      size: document.size,
      category: document.category,
      kind: document.kind,
      claimId: document.claimId?.toString(),
      carbonAssessmentId: document.carbonAssessmentId?.toString(),
      activitySection: document.activitySection,
      activityKey: document.activityKey,
      activityIndex: document.activityIndex,
      createdAt: document.createdAt,
    })),
    verifierRemarks: latestVerification?.remarks ?? null,
    verificationDecision: latestVerification?.decision ?? null,
    qr,
  };
}

export async function createSupplierProduct(userId: string, input: {
  name: string;
  description: string;
  category: string;
  productCode?: string;
  brandName?: string;
  specifications?: string;
  manufacturingLocation?: string;
  materials?: string[];
  manufacturingProcess?: string;
  productionDetails?: string;
}) {
  const product = await ProductModel.create({
    supplierId: userId,
    ...input,
    status: 'DRAFT',
  });
  return productSummary(product);
}

export async function updateSupplierProduct(
  userId: string,
  productId: string,
  input: {
    name?: string;
    description?: string;
    category?: string;
    productCode?: string;
    brandName?: string;
    specifications?: string;
    manufacturingLocation?: string;
    materials?: string[];
    manufacturingProcess?: string;
    productionDetails?: string;
  },
) {
  const product = await getOwnedProduct(userId, productId);
  assertEditable(product.status);
  Object.assign(product, input);
  await product.save();
  return productSummary(product);
}

export async function deleteSupplierProduct(userId: string, productId: string): Promise<void> {
  const product = await getOwnedProduct(userId, productId);
  if (product.status !== 'DRAFT') {
    throw serviceError(409, 'PRODUCT_NOT_DELETABLE', 'Only draft products can be deleted.');
  }
  const documents = await UploadedDocumentModel.find({ productId, supplierId: userId }).select('_id').lean();
  for (const document of documents) {
    await removeStoredDocument(document._id.toString());
  }
  await Promise.all([
    SustainabilityClaimModel.deleteMany({ productId, supplierId: userId }),
    ProductModel.deleteOne({ _id: productId, supplierId: userId }),
  ]);
}

export async function createClaim(
  userId: string,
  productId: string,
  input: {
    title: string;
    description: string;
    category: string;
    supportingExplanation: string;
    requiresEvidence: boolean;
  },
) {
  const product = await getOwnedProduct(userId, productId);
  assertEditable(product.status);
  const claim = await SustainabilityClaimModel.create({
    ...input,
    productId,
    supplierId: userId,
    status: 'PENDING',
  });
  product.claimIds.push(claim._id);
  await product.save();
  return claim;
}

export async function updateClaim(
  userId: string,
  productId: string,
  claimId: string,
  input: {
    title?: string;
    description?: string;
    category?: string;
    supportingExplanation?: string;
    requiresEvidence?: boolean;
  },
) {
  const product = await getOwnedProduct(userId, productId);
  assertEditable(product.status);
  const claim = await SustainabilityClaimModel.findOne({ _id: claimId, productId, supplierId: userId });
  if (!claim) {
    throw serviceError(404, 'CLAIM_NOT_FOUND', 'Sustainability claim not found.');
  }
  Object.assign(claim, input);
  await claim.save();
  return claim;
}

export async function deleteClaim(userId: string, productId: string, claimId: string): Promise<void> {
  const product = await getOwnedProduct(userId, productId);
  assertEditable(product.status);
  const claim = await SustainabilityClaimModel.findOne({ _id: claimId, productId, supplierId: userId });
  if (!claim) {
    throw serviceError(404, 'CLAIM_NOT_FOUND', 'Sustainability claim not found.');
  }
  await UploadedDocumentModel.updateMany(
    { productId, supplierId: userId, claimId },
    { $unset: { claimId: 1 } },
  );
  product.claimIds = product.claimIds.filter((id) => !id.equals(claim._id));
  await Promise.all([product.save(), claim.deleteOne()]);
}

export async function saveProductDocument(
  userId: string,
  productId: string,
  file: Express.Multer.File,
  input: {
    category: string;
    kind: 'EVIDENCE' | 'PRODUCT_IMAGE';
    claimId?: string;
    carbonAssessmentId?: string;
    activitySection?: string;
    activityKey?: string;
    activityIndex?: number;
  },
) {
  const product = await getOwnedProduct(userId, productId);
  const extension = extensionFor(file);
  verifyFileSignature(file);
  if (input.kind === 'PRODUCT_IMAGE' && !file.mimetype.startsWith('image/')) {
    throw serviceError(400, 'INVALID_PRODUCT_IMAGE', 'Product images must be JPG or PNG files.');
  }

  let claim;
  if (input.claimId) {
    claim = await SustainabilityClaimModel.findOne({
      _id: input.claimId,
      productId,
      supplierId: userId,
    });
    if (!claim) {
      throw serviceError(404, 'CLAIM_NOT_FOUND', 'Sustainability claim not found.');
    }
  }
  if (input.carbonAssessmentId) {
    const assessment = await CarbonAssessmentModel.findOne({
      _id: input.carbonAssessmentId,
      productId,
      supplierId: userId,
    }).select('_id review').lean();
    const canReviseCarbon = product.status === 'ACCEPTED' && assessment?.review.status === 'REVISION_REQUIRED';
    if (!assessment) {
      throw serviceError(404, 'CARBON_ASSESSMENT_NOT_FOUND', 'Carbon assessment not found for this product.');
    }
    if (product.status !== 'DRAFT' && product.status !== 'REVISION_REQUIRED' && !canReviseCarbon) {
      throw serviceError(409, 'PRODUCT_NOT_EDITABLE', 'Evidence can be changed only for an editable product or a requested carbon revision.');
    }
  } else {
    assertEditable(product.status);
  }

  await mkdir(privateUploadDirectory, { recursive: true });
  const storageKey = `${randomUUID()}${extension}`;
  const absolutePath = path.join(privateUploadDirectory, storageKey);
  await writeFile(absolutePath, file.buffer, { flag: 'wx' });
  let document;
  const previousImageId = product.imageDocumentId?.toString();
  try {
    document = await UploadedDocumentModel.create({
      supplierId: userId,
      productId,
      ...(claim ? { claimId: claim._id } : {}),
      ...(input.carbonAssessmentId ? { carbonAssessmentId: input.carbonAssessmentId } : {}),
      ...(input.activitySection ? { activitySection: input.activitySection } : {}),
      ...(input.activityKey ? { activityKey: input.activityKey } : {}),
      ...(input.activityIndex !== undefined ? { activityIndex: input.activityIndex } : {}),
      fileName: safeFileName(file.originalname),
      contentType: file.mimetype,
      storageKey,
      size: file.size,
      category: input.category,
      kind: input.kind,
    });
    if (claim) {
      await SustainabilityClaimModel.updateOne(
        { _id: claim._id, supplierId: userId },
        { $addToSet: { evidenceDocumentIds: document._id } },
      );
    }
    const productUpdate: Record<string, unknown> = {
      $addToSet: { documentIds: document._id },
      ...(input.kind === 'PRODUCT_IMAGE' ? { $set: { imageDocumentId: document._id } } : {}),
    };
    const productUpdateResult = await ProductModel.updateOne(
      { _id: product._id, supplierId: userId },
      productUpdate,
    );
    if (productUpdateResult.matchedCount !== 1) {
      throw serviceError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
    }
  } catch (error) {
    if (document) {
      const productRollback: Record<string, unknown> = {
        $pull: { documentIds: document._id },
      };
      if (input.kind === 'PRODUCT_IMAGE') {
        if (previousImageId) {
          productRollback['$set'] = { imageDocumentId: new Types.ObjectId(previousImageId) };
        } else {
          productRollback['$unset'] = { imageDocumentId: 1 };
        }
      }
      await Promise.all([
        ProductModel.updateOne({ _id: product._id, supplierId: userId }, productRollback),
        ...(claim
          ? [
              SustainabilityClaimModel.updateOne(
                { _id: claim._id, supplierId: userId },
                { $pull: { evidenceDocumentIds: document._id } },
              ),
            ]
          : []),
        UploadedDocumentModel.deleteOne({ _id: document._id }),
      ]);
    }
    await unlink(absolutePath).catch((cleanupError: NodeJS.ErrnoException) => {
      if (cleanupError.code !== 'ENOENT') throw cleanupError;
    });
    throw error;
  }

  return {
    id: document.id,
    fileName: document.fileName,
    contentType: document.contentType,
    size: document.size,
    category: document.category,
    kind: document.kind,
    claimId: document.claimId?.toString(),
    carbonAssessmentId: document.carbonAssessmentId?.toString(),
    activitySection: document.activitySection,
    activityKey: document.activityKey,
    activityIndex: document.activityIndex,
    createdAt: document.createdAt,
  };
}

export async function listProductDocuments(userId: string, productId: string) {
  await getOwnedProduct(userId, productId);
  const documents = await UploadedDocumentModel.find({ supplierId: userId, productId })
    .select('-supplierId -productId -storageKey')
    .sort({ createdAt: -1 })
    .lean();
  return documents.map((document) => ({
    id: document._id.toString(),
    fileName: document.fileName,
    contentType: document.contentType,
    size: document.size,
    category: document.category,
    kind: document.kind,
    claimId: document.claimId?.toString(),
    carbonAssessmentId: document.carbonAssessmentId?.toString(),
    activitySection: document.activitySection,
    activityKey: document.activityKey,
    activityIndex: document.activityIndex,
    createdAt: document.createdAt,
  }));
}

export async function getSupplierDocument(userId: string, documentId: string) {
  const document = await UploadedDocumentModel.findOne({
    _id: documentId,
    supplierId: userId,
  }).select('-supplierId');
  if (!document) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
  }
  return {
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
    fileName: document.fileName,
    contentType: document.contentType,
  };
}

export async function removeProductDocument(
  userId: string,
  productId: string,
  documentId: string,
): Promise<void> {
  const product = await getOwnedProduct(userId, productId);
  const document = await UploadedDocumentModel.findOne({
    _id: documentId,
    productId,
    supplierId: userId,
  });
  if (!document) {
    throw serviceError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
  }
  const carbonAssessment = document.carbonAssessmentId
    ? await CarbonAssessmentModel.findOne({
      _id: document.carbonAssessmentId,
      productId,
      supplierId: userId,
    }).select('review.status').lean()
    : null;
  const canReviseCarbon = product.status === 'ACCEPTED' && carbonAssessment?.review.status === 'REVISION_REQUIRED';
  if (product.status !== 'DRAFT' && product.status !== 'REVISION_REQUIRED' && !canReviseCarbon) {
    throw serviceError(409, 'PRODUCT_NOT_EDITABLE', 'Evidence can be changed only for an editable product or a requested carbon revision.');
  }
  product.documentIds = product.documentIds.filter((id) => !id.equals(document._id));
  if (product.imageDocumentId?.equals(document._id)) {
    product.imageDocumentId = undefined;
  }
  if (document.claimId) {
    await SustainabilityClaimModel.updateOne(
      { _id: document.claimId, supplierId: userId },
      { $pull: { evidenceDocumentIds: document._id } },
    );
  }
  const documentObjectId = document._id;
  await Promise.all([
    product.save(),
    CarbonAssessmentModel.updateOne(
      { productId, supplierId: userId },
      {
        $pull: {
          'electricity.evidenceDocumentIds': documentObjectId,
          'fuels.$[].evidenceDocumentIds': documentObjectId,
          'materials.$[].evidenceDocumentIds': documentObjectId,
          'transportation.$[].evidenceDocumentIds': documentObjectId,
          'waste.evidenceDocumentIds': documentObjectId,
          'water.evidenceDocumentIds': documentObjectId,
        },
      },
    ),
    removeStoredDocument(document.id),
  ]);
}

export async function submitProduct(
  userId: string,
  productId: string,
  options: { allowVerificationClaimResubmission?: boolean } = {},
) {
  const product = await getOwnedProduct(userId, productId);
  if (product.verificationClaimId && !options.allowVerificationClaimResubmission) {
    throw serviceError(
      409,
      'VERIFICATION_CLAIM_WORKFLOW_REQUIRED',
      'This product has a verification claim. Use the claim resubmission workflow instead.',
    );
  }
  assertEditable(product.status);
  const isResubmission = product.status === 'REVISION_REQUIRED';
  if (!product.name.trim() || !product.description.trim() || !product.category.trim()) {
    throw serviceError(400, 'PRODUCT_DETAILS_REQUIRED', 'Product name, description and category are required.');
  }
  const claims = await SustainabilityClaimModel.find({ productId, supplierId: userId }).lean();
  if (claims.length === 0) {
    throw serviceError(400, 'CLAIM_REQUIRED', 'Add at least one sustainability claim before submission.');
  }
  const evidenceRequiredClaims = claims.filter((claim) => claim.requiresEvidence);
  if (evidenceRequiredClaims.length > 0) {
    const claimIds = evidenceRequiredClaims.map((claim) => claim._id);
    const evidence = await UploadedDocumentModel.find({
      supplierId: userId,
      productId,
      claimId: { $in: claimIds },
      kind: 'EVIDENCE',
    })
      .select('claimId')
      .lean();
    const claimsWithEvidence = new Set(evidence.map((document) => document.claimId?.toString()));
    const missingEvidence = evidenceRequiredClaims.filter(
      (claim) => !claimsWithEvidence.has(claim._id.toString()),
    );
    if (missingEvidence.length > 0) {
      throw serviceError(
        400,
        'CLAIM_EVIDENCE_REQUIRED',
        'Upload supporting evidence for every claim marked as requiring evidence.',
      );
    }
  }

  let carbonAssessment = product.carbonAssessmentId
    ? await CarbonAssessmentModel.findOne({
      _id: product.carbonAssessmentId,
      productId,
      supplierId: userId,
    }).lean()
    : null;
  carbonAssessment ??= await CarbonAssessmentModel.findOne({ productId, supplierId: userId }).lean();
  if (!carbonAssessment) {
    const message = product.carbonAssessmentId
      ? 'The product carbon assessment reference does not resolve to an assessment owned by this product and supplier. Save and attach the assessment again before submitting.'
      : 'No carbon assessment exists for this product and supplier. Save and attach a carbon assessment before submitting.';
    throw serviceError(409, 'CARBON_ASSESSMENT_REQUIRED', message);
  }
  const requiredCarbonEvidence: Array<{ activity: string; documentIds: Types.ObjectId[] }> = [];
  if ((carbonAssessment.electricity.quantityKwh ?? 0) > 0) {
    requiredCarbonEvidence.push({ activity: 'electricity', documentIds: carbonAssessment.electricity.evidenceDocumentIds });
  }
  carbonAssessment.fuels.filter((item) => (item.quantity ?? 0) > 0).forEach((item) => {
    requiredCarbonEvidence.push({ activity: `fuel ${item.key}`, documentIds: item.evidenceDocumentIds });
  });
  carbonAssessment.materials.filter((item) => (item.quantity ?? 0) > 0).forEach((item) => {
    requiredCarbonEvidence.push({ activity: `material ${item.key}`, documentIds: item.evidenceDocumentIds });
  });
  carbonAssessment.transportation
    .filter((item) => (item.distanceKm ?? 0) > 0 && (item.cargoTonnes ?? 0) > 0)
    .forEach((item) => {
      requiredCarbonEvidence.push({ activity: `${item.mode} transportation`, documentIds: item.evidenceDocumentIds });
    });
  if ((carbonAssessment.waste.generatedQuantity ?? 0) > 0) {
    requiredCarbonEvidence.push({ activity: 'waste management', documentIds: carbonAssessment.waste.evidenceDocumentIds });
  }
  if ((carbonAssessment.water.quantity ?? 0) > 0 || (carbonAssessment.water.wastewaterQuantity ?? 0) > 0) {
    requiredCarbonEvidence.push({ activity: 'water and wastewater', documentIds: carbonAssessment.water.evidenceDocumentIds });
  }
  const carbonEvidenceIds = [...new Set(requiredCarbonEvidence.flatMap(({ documentIds }) => documentIds.map(String)))];
  const validCarbonEvidence = carbonEvidenceIds.length
    ? new Set((await UploadedDocumentModel.find({
      _id: { $in: carbonEvidenceIds },
      productId,
      supplierId: userId,
      kind: 'EVIDENCE',
    }).select('_id').lean()).map((document) => document._id.toString()))
    : new Set<string>();
  const missingCarbonEvidence = requiredCarbonEvidence.filter(({ documentIds }) =>
    !documentIds.some((documentId) => validCarbonEvidence.has(documentId.toString())));
  if (missingCarbonEvidence.length > 0) {
    throw serviceError(
      409,
      'CARBON_EVIDENCE_REQUIRED',
      `Upload valid product evidence for each reported carbon activity before submission: ${missingCarbonEvidence.map(({ activity }) => activity).join(', ')}.`,
    );
  }
  if (!product.carbonAssessmentId?.equals(carbonAssessment._id)) {
    product.carbonAssessmentId = carbonAssessment._id;
  }

  product.status = 'PENDING';
  product.submittedAt = new Date();
  await product.save();
  if (isResubmission) {
    await SustainabilityClaimModel.updateMany(
      { productId, supplierId: userId },
      { $set: { status: 'PENDING' } },
    );
    await CarbonAssessmentModel.updateOne(
      { productId, supplierId: userId },
      {
        $set: { 'review.status': 'PENDING_REVIEW' },
        $unset: { 'review.verifierId': 1, 'review.remarks': 1, 'review.decidedAt': 1 },
      },
    );
    carbonAssessment = await CarbonAssessmentModel.findOne({ productId, supplierId: userId }).lean();
    if (!carbonAssessment) {
      throw serviceError(409, 'CARBON_ASSESSMENT_REQUIRED', 'The linked carbon assessment could not be loaded for product resubmission.');
    }
  }
  return { ...productSummary(product), carbonAssessment };
}

export function isAccountActive(status: AccountStatus): boolean {
  return status === 'APPROVED';
}
