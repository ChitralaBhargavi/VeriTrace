import { randomBytes } from 'node:crypto';
import path from 'node:path';
import QRCode from 'qrcode';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import {
  ProductModel,
  CarbonAssessmentModel,
  QRScanEventModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  UserRole,
  VerificationRecordModel,
} from '../models';

const publicIdPattern = /^[A-Za-z0-9_-]{32}$/;

function serviceError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

export function isPublicQrId(value: string): boolean {
  return publicIdPattern.test(value);
}

export function publicVerificationUrl(publicId: string): string {
  return `${config.publicAppUrl}/verify/${encodeURIComponent(publicId)}`;
}

function publicVerifierSummary(remarks?: string): string | null {
  if (!remarks) return null;
  const sanitized = remarks
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted]')
    .replace(/\bhttps?:\/\/\S+/gi, '[redacted link]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[redacted contact]')
    .trim()
    .slice(0, 500);
  return sanitized || null;
}

export async function ensureAcceptedProductQr(productId: string) {
  let product = await ProductModel.findOne({ _id: productId, status: 'ACCEPTED' })
    .select('+qrPublicId')
    .lean();
  if (!product) return null;
  if (!product.qrPublicId) {
    const publicId = randomBytes(24).toString('base64url');
    const updated = await ProductModel.findOneAndUpdate(
      { _id: product._id, status: 'ACCEPTED', $or: [{ qrPublicId: { $exists: false } }, { qrPublicId: null }] },
      { $set: { qrPublicId: publicId, qrGeneratedAt: new Date() } },
      { new: true, runValidators: true },
    )
      .select('+qrPublicId')
      .lean();
    product = updated ?? await ProductModel.findOne({ _id: product._id, status: 'ACCEPTED' })
      .select('+qrPublicId')
      .lean();
  }
  if (!product?.qrPublicId) return null;
  return {
    publicId: product.qrPublicId,
    status: 'ACTIVE' as const,
    generatedAt: product.qrGeneratedAt,
    publicUrl: publicVerificationUrl(product.qrPublicId),
    imageUrl: `/api/qr/products/${product._id.toString()}/image`,
  };
}

export async function getAuthorizedProductQr(
  productId: string,
  userId: string,
  role: UserRole,
) {
  const product = await ProductModel.findOne({
    _id: productId,
    status: 'ACCEPTED',
    ...(role === 'SUPPLIER' ? { supplierId: userId } : {}),
  })
    .select('_id')
    .lean();
  if (!product) {
    throw serviceError(404, 'QR_NOT_AVAILABLE', 'An active QR code is not available for this product.');
  }
  return ensureAcceptedProductQr(productId);
}

export async function getProductQrPng(productId: string, userId: string, role: UserRole) {
  const qr = await getAuthorizedProductQr(productId, userId, role);
  if (!qr) {
    throw serviceError(404, 'QR_NOT_AVAILABLE', 'An active QR code is not available for this product.');
  }
  const image = await QRCode.toBuffer(qr.publicUrl, {
    type: 'png',
    errorCorrectionLevel: 'Q',
    margin: 2,
    width: 512,
  });
  return { image, fileName: 'veritrace-product-qr.png' };
}

export async function getPublicProduct(publicId: string) {
  if (!isPublicQrId(publicId)) {
    throw serviceError(404, 'PUBLIC_PRODUCT_NOT_FOUND', 'This VeriTrace QR code is invalid or unavailable.');
  }
  const product = await ProductModel.findOne({ qrPublicId: publicId, status: 'ACCEPTED' })
    .select('+qrPublicId')
    .lean();
  if (!product) {
    throw serviceError(404, 'PUBLIC_PRODUCT_NOT_FOUND', 'This product is not currently eligible for public verification.');
  }

  const [supplier, claims, verification, verificationHistory, assessment] = await Promise.all([
    UserModel.findById(product.supplierId).select('companyName').lean(),
    SustainabilityClaimModel
      .find({ productId: product._id, supplierId: product.supplierId, status: 'ACCEPTED' })
      .sort({ createdAt: 1 })
      .select('title description category status')
      .lean(),
    VerificationRecordModel
      .findOne({ productId: product._id, decision: 'ACCEPTED' })
      .sort({ decidedAt: -1 })
      .select('decidedAt remarks')
      .lean(),
    VerificationRecordModel
      .find({ productId: product._id })
      .sort({ decidedAt: 1 })
      .select('decision decidedAt')
      .lean(),
    product.carbonAssessmentId
      ? CarbonAssessmentModel.findOne({
          _id: product.carbonAssessmentId,
          productId: product._id,
          supplierId: product.supplierId,
          'review.status': 'ACCEPTED',
        })
          .select('productionBatchId reportingPeriodStart reportingPeriodEnd productionQuantity productionUnit manufacturingLocation')
          .lean()
      : Promise.resolve(null),
  ]);
  if (!verification) {
    throw serviceError(404, 'PUBLIC_PRODUCT_NOT_FOUND', 'This product has no current accepted verification record.');
  }
  await QRScanEventModel.create({ productId: product._id, publicId });
  return {
    name: product.name,
    description: product.description,
    category: product.category,
    imageUrl: product.imageDocumentId
      ? `/api/public/products/${encodeURIComponent(publicId)}/image`
      : undefined,
    supplier: supplier?.companyName ?? 'Supplier unavailable',
    materials: product.materials,
    manufacturingLocation: product.manufacturingLocation,
    manufacturingProcess: product.manufacturingProcess,
    productionDetails: product.productionDetails,
    status: 'ACCEPTED' as const,
    verifiedAt: verification.decidedAt,
    verifierSummary: publicVerifierSummary(verification.remarks),
    claims: claims.map((claim) => ({
      title: claim.title,
      description: claim.description,
      category: claim.category,
      status: claim.status,
    })),
    carbonAssessment: assessment ? {
      status: 'ACCEPTED' as const,
      productionBatchId: assessment.productionBatchId,
      reportingPeriodStart: assessment.reportingPeriodStart,
      reportingPeriodEnd: assessment.reportingPeriodEnd,
      productionQuantity: assessment.productionQuantity,
      productionUnit: assessment.productionUnit,
      manufacturingLocation: assessment.manufacturingLocation,
    } : null,
    verificationHistory: verificationHistory.map((record) => ({
      decision: record.decision,
      decidedAt: record.decidedAt,
    })),
    verificationStatement:
      'This information is based on the product and verification records currently available in VeriTrace.',
  };
}

export async function getPublicProductImage(publicId: string) {
  if (!isPublicQrId(publicId)) {
    throw serviceError(404, 'PUBLIC_PRODUCT_NOT_FOUND', 'This VeriTrace QR code is invalid or unavailable.');
  }
  const product = await ProductModel.findOne({ qrPublicId: publicId, status: 'ACCEPTED' })
    .select('+qrPublicId supplierId imageDocumentId')
    .lean();
  if (!product?.imageDocumentId) {
    throw serviceError(404, 'PUBLIC_IMAGE_NOT_FOUND', 'No public product image is available.');
  }
  const document = await UploadedDocumentModel.findOne({
    _id: product.imageDocumentId,
    productId: product._id,
    supplierId: product.supplierId,
    kind: 'PRODUCT_IMAGE',
  }).select('storageKey fileName contentType');
  if (!document || !document.contentType.startsWith('image/')) {
    throw serviceError(404, 'PUBLIC_IMAGE_NOT_FOUND', 'No public product image is available.');
  }
  return {
    absolutePath: path.join(privateUploadDirectory, document.storageKey),
    fileName: document.fileName,
    contentType: document.contentType,
  };
}
