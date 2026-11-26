import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import { connectToDatabase } from '../database/connect';
import {
  CarbonAssessmentModel,
  ProductModel,
  QRScanEventModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
} from '../models';

const unique = randomUUID();
const password = 'QrTestPassword!123';
let server: ReturnType<typeof app.listen> | undefined;
let passed = 0;
const testStorageKeys: string[] = [];

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passed++;
  console.info(`PASS ${name}`);
}

async function request(
  apiUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> | Array<Record<string, unknown>> | null; bytes?: Uint8Array }> {
  const response = await fetch(`${apiUrl}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (response.status === 204) return { status: 204, body: null };
  if (response.headers.get('content-type')?.startsWith('image/')) {
    return { status: response.status, body: null, bytes: new Uint8Array(await response.arrayBuffer()) };
  }
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown> | Array<Record<string, unknown>>,
  };
}

function token(userId: string, role: string): string {
  return jwt.sign({ role }, config.jwtSecret, { subject: userId, expiresIn: '10m' });
}

async function makeUser(name: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'ORGANIZATION_ADMIN' | 'SUSTAINABILITY_MANAGER') {
  return UserModel.create({
    fullName: name,
    email: `${role.toLowerCase()}-${unique}-${name.toLowerCase().replaceAll(' ', '-')}@example.test`,
    passwordHash: await bcrypt.hash(password, 4),
    role,
    accountStatus: 'APPROVED',
    companyName: role === 'SUPPLIER' ? 'VeriTrace Public Goods Ltd' : undefined,
  });
}

async function makeProduct(
  supplierId: string,
  name: string,
  status: 'DRAFT' | 'PENDING' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUIRED',
) {
  const product = await ProductModel.create({
    supplierId,
    name,
    description: `${name} public traceability description.`,
    category: 'Reusable materials',
    brandName: 'Private brand field',
    specifications: 'Internal specification field',
    manufacturingLocation: 'Wellington',
    materials: ['recycled glass'],
    manufacturingProcess: 'Low-energy molding',
    productionDetails: 'Small-batch manufacturing',
    claimIds: [],
    documentIds: [],
    status,
    submittedAt: status === 'DRAFT' ? undefined : new Date(),
  });
  const claim = await SustainabilityClaimModel.create({
    supplierId,
    productId: product._id,
    title: `${name} recycled materials claim`,
    description: 'Made with verified recycled materials.',
    category: 'Materials',
    supportingExplanation: 'Private supplier explanation must not be public.',
    requiresEvidence: true,
    evidenceDocumentIds: [],
    status: 'ACCEPTED',
    decisionHistory: [],
  });
  product.claimIds = [claim._id];
  await product.save();
  return { product, claim };
}

async function acceptProduct(
  api: string,
  productId: string,
  verifierToken: string,
  remarks = 'All eligible sustainability claims were independently checked.',
) {
  return request(api, `/verifier/products/${productId}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks },
  });
}

async function run(): Promise<void> {
  const databaseName = new URL(config.mongodbUri).pathname.replace(/^\//, '');
  if (!databaseName.includes('phase7-test')) {
    throw new Error('Use an isolated MONGODB_URI whose database name contains "phase7-test".');
  }
  await connectToDatabase();

  const supplier = await makeUser('QR Supplier', 'SUPPLIER');
  const otherSupplier = await makeUser('Other Supplier', 'SUPPLIER');
  const verifier = await makeUser('QR Verifier', 'THIRD_PARTY_VERIFIER');
  const admin = await makeUser('QR Admin', 'ORGANIZATION_ADMIN');
  const manager = await makeUser('QR Manager', 'SUSTAINABILITY_MANAGER');
  const supplierToken = token(supplier.id, 'SUPPLIER');
  const otherSupplierToken = token(otherSupplier.id, 'SUPPLIER');
  const verifierToken = token(verifier.id, 'THIRD_PARTY_VERIFIER');
  const adminToken = token(admin.id, 'ORGANIZATION_ADMIN');
  const managerToken = token(manager.id, 'SUSTAINABILITY_MANAGER');

  const acceptance = await makeProduct(supplier.id, 'Public verified bottle', 'UNDER_REVIEW');
  const secondAcceptance = await makeProduct(supplier.id, 'Public verified container', 'UNDER_REVIEW');
  const restricted = new Map<string, string>();
  for (const status of ['DRAFT', 'PENDING', 'REJECTED', 'REVISION_REQUIRED'] as const) {
    const item = await makeProduct(supplier.id, `Restricted ${status} product`, status);
    restricted.set(status, item.product.id);
  }

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine API test port.');
  const api = `http://127.0.0.1:${address.port}/api`;

  const pendingQr = await request(api, `/qr/products/${restricted.get('PENDING')}`, { token: supplierToken });
  const underReviewQr = await request(api, `/qr/products/${acceptance.product.id}`, { token: supplierToken });
  const rejectedQr = await request(api, `/qr/products/${restricted.get('REJECTED')}`, { token: supplierToken });
  const revisionQr = await request(api, `/qr/products/${restricted.get('REVISION_REQUIRED')}`, { token: supplierToken });
  const draftQr = await request(api, `/qr/products/${restricted.get('DRAFT')}`, { token: supplierToken });
  check('QR is not available for pending products', pendingQr.status === 404);
  check('QR is not available while a product is under review', underReviewQr.status === 404);
  check('QR is not available for rejected products', rejectedQr.status === 404);
  check('QR is not available for revision-required products', revisionQr.status === 404);
  check('QR is not available for draft products', draftQr.status === 404);

  const acceptedResponse = await acceptProduct(api, acceptance.product.id, verifierToken);
  const secondAcceptedResponse = await acceptProduct(
    api,
    secondAcceptance.product.id,
    verifierToken,
    'Contact qa@example.test at +1 555 123 4567 for details.',
  );
  check('Verifier acceptance activates QR metadata for accepted products', acceptedResponse.status === 200 && secondAcceptedResponse.status === 200);
  const acceptedSaved = await ProductModel.findById(acceptance.product.id).select('+qrPublicId qrGeneratedAt').lean();
  const secondSaved = await ProductModel.findById(secondAcceptance.product.id).select('+qrPublicId').lean();
  check('QR identifiers are unique, non-guessable and stored on accepted products', Boolean(acceptedSaved?.qrPublicId && /^[A-Za-z0-9_-]{32}$/.test(acceptedSaved.qrPublicId) && secondSaved?.qrPublicId && acceptedSaved.qrPublicId !== secondSaved.qrPublicId));
  const assessment = await CarbonAssessmentModel.create({
    productId: acceptance.product._id,
    supplierId: supplier._id,
    productionBatchId: 'qr-test-batch',
    reportingPeriodStart: new Date('2025-01-01'),
    reportingPeriodEnd: new Date('2025-12-31'),
    productionQuantity: 100,
    productionUnit: 'piece',
    batchSize: 100,
    manufacturingLocation: 'Wellington',
    electricity: { quantityKwh: 0, source: 'GRID', renewablePercentage: 0, evidenceDocumentIds: [] },
    fuels: [],
    materials: [],
    transportation: [],
    waste: {
      generatedQuantity: 0,
      unit: 'kg',
      recycledQuantity: 0,
      landfilledQuantity: 0,
      incineratedQuantity: 0,
      otherDisposalQuantity: 0,
      evidenceDocumentIds: [],
    },
    water: { quantity: 0, unit: 'L', evidenceDocumentIds: [] },
    review: { status: 'ACCEPTED', verifierId: verifier._id, remarks: '', decidedAt: new Date(), history: [] },
  });
  await ProductModel.updateOne({ _id: acceptance.product._id }, { $set: { carbonAssessmentId: assessment._id } });

  const imageKey = `phase7-public-image-${unique}.png`;
  testStorageKeys.push(imageKey);
  await mkdir(privateUploadDirectory, { recursive: true });
  await writeFile(
    path.join(privateUploadDirectory, imageKey),
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WQAAAABJRU5ErkJggg==', 'base64'),
    { flag: 'wx' },
  );
  const publicImageDocument = await UploadedDocumentModel.create({
    supplierId: supplier._id,
    productId: acceptance.product._id,
    fileName: 'public-product-image.png',
    contentType: 'image/png',
    storageKey: imageKey,
    size: 70,
    category: 'Product image',
    kind: 'PRODUCT_IMAGE',
  });
  await ProductModel.updateOne(
    { _id: acceptance.product._id },
    { $set: { imageDocumentId: publicImageDocument._id } },
  );

  const noToken = await request(api, `/qr/products/${acceptance.product.id}`);
  check('QR management endpoints require authentication', noToken.status === 401);
  const manualSupplierActivation = await request(api, `/qr/products/${acceptance.product.id}`, {
    method: 'POST',
    token: supplierToken,
    body: { active: true },
  });
  check('Supplier cannot manually activate QR codes', manualSupplierActivation.status === 404);
  const supplierWrongOwner = await request(api, `/qr/products/${acceptance.product.id}`, { token: otherSupplierToken });
  check('Supplier can only retrieve their own product QR', supplierWrongOwner.status === 404);

  const qrMetadata = await request(api, `/qr/products/${acceptance.product.id}`, { token: supplierToken });
  const qr = qrMetadata.body as Record<string, unknown> | null;
  const publicId = typeof qr?.['publicId'] === 'string' ? qr['publicId'] : '';
  check('Authorized supplier receives active QR URL and metadata', qrMetadata.status === 200 && qr?.['status'] === 'ACTIVE' && typeof qr?.['publicUrl'] === 'string');
  const repeatedQrMetadata = await request(api, `/qr/products/${acceptance.product.id}`, { token: supplierToken });
  check('Repeated QR retrieval reuses the same generated identifier', repeatedQrMetadata.status === 200 && (repeatedQrMetadata.body as Record<string, unknown>)['publicId'] === publicId);
  const png = await request(api, `/qr/products/${acceptance.product.id}/image`, { token: supplierToken });
  check('Authorized user can download a generated PNG QR code', png.status === 200 && png.bytes?.[0] === 137 && png.bytes[1] === 80 && png.bytes[2] === 78 && png.bytes[3] === 71);

  const publicLookup = await request(api, `/public/products/${publicId}`);
  const publicProduct = publicLookup.body as Record<string, unknown> | null;
  check('Public product verification works without login', publicLookup.status === 200 && publicProduct?.['status'] === 'ACCEPTED');
  const publicClaims = publicProduct?.['claims'] as Array<Record<string, unknown>> | undefined;
  check('Public response includes accepted claim details and verification date', publicClaims?.length === 1 && publicClaims[0]?.['status'] === 'ACCEPTED' && typeof publicProduct?.['verifiedAt'] === 'string');
  const publicHistory = publicProduct?.['verificationHistory'] as Array<Record<string, unknown>> | undefined;
  const publicAssessment = publicProduct?.['carbonAssessment'] as Record<string, unknown> | null;
  check(
    'Public response includes the linked accepted assessment summary',
    publicAssessment?.['status'] === 'ACCEPTED' &&
      publicAssessment?.['productionBatchId'] === 'qr-test-batch' &&
      publicAssessment?.['productionQuantity'] === 100 &&
      publicAssessment?.['manufacturingLocation'] === 'Wellington',
  );
  check(
    'Public response includes a verifier summary and minimal decision history without internal IDs, documents, evidence or remarks',
    Boolean(publicProduct) &&
      !('_id' in publicProduct!) &&
      !('id' in publicProduct!) &&
      typeof publicProduct?.['supplier'] === 'string' &&
      !('documents' in publicProduct!) &&
      !('supportingExplanation' in (publicClaims?.[0] ?? {})) &&
      !('remarks' in publicProduct!) &&
      publicHistory?.length === 1 &&
      publicHistory[0]?.['decision'] === 'ACCEPTED' &&
      !('id' in (publicHistory[0] ?? {})) &&
      publicProduct?.['verifierSummary'] === 'All eligible sustainability claims were independently checked.',
  );
  const publicImage = await request(api, `/public/products/${publicId}/image`);
  check('Public endpoint serves only the accepted product image from private storage', publicImage.status === 200 && publicImage.bytes?.[0] === 137 && publicImage.bytes[1] === 80 && publicImage.bytes[2] === 78 && publicImage.bytes[3] === 71);
  check('Successful public lookups are recorded as privacy-minimal scan events', await QRScanEventModel.countDocuments({ productId: acceptance.product._id, publicId }) === 1);
  const invalidPublic = await request(api, '/public/products/not-a-valid-qr-identifier');
  check('Malformed and unknown QR identifiers are rejected', invalidPublic.status === 404);
  const secondQrId = secondSaved?.qrPublicId;
  const sanitizedPublic = secondQrId ? await request(api, `/public/products/${secondQrId}`) : { status: 0, body: null };
  const sanitizedSummary = (sanitizedPublic.body as Record<string, unknown> | null)?.['verifierSummary'];
  check('Public verifier summaries redact contact details', sanitizedPublic.status === 200 && sanitizedSummary === 'Contact [redacted] at [redacted contact] for details.');

  const supplierDetails = await request(api, `/supplier/products/${acceptance.product.id}`, { token: supplierToken });
  const supplierProduct = supplierDetails.body as Record<string, unknown> | null;
  check('Supplier product details show QR availability after verifier acceptance', supplierDetails.status === 200 && (supplierProduct?.['qr'] as Record<string, unknown> | undefined)?.['status'] === 'ACTIVE');
  const managerDetails = await request(api, `/manager/products/${acceptance.product.id}`, { token: managerToken });
  const managerProduct = managerDetails.body as Record<string, unknown> | null;
  check('Manager product details include read-only QR information', managerDetails.status === 200 && (managerProduct?.['qr'] as Record<string, unknown> | undefined)?.['publicId'] === publicId);
  const adminProducts = await request(api, '/admin/products', { token: adminToken });
  const adminRows = adminProducts.body as Array<Record<string, unknown>>;
  check('Admin monitoring displays QR state without decision controls', adminProducts.status === 200 && adminRows.some((row) => row['id'] === acceptance.product.id && row['qrActive'] === true));
  const verifierDetails = await request(api, `/verifier/products/${acceptance.product.id}`, { token: verifierToken });
  check('Verifier product details can show QR metadata after acceptance', verifierDetails.status === 200 && Boolean((verifierDetails.body as Record<string, unknown>)['qr']));

  await ProductModel.updateOne({ _id: acceptance.product._id }, { $set: { status: 'REVISION_REQUIRED' } });
  const revokedPublic = await request(api, `/public/products/${publicId}`);
  const revokedImage = await request(api, `/public/products/${publicId}/image`);
  const revokedPng = await request(api, `/qr/products/${acceptance.product.id}/image`, { token: supplierToken });
  check('Public lookup, image and QR image are blocked after product eligibility is revoked', revokedPublic.status === 404 && revokedImage.status === 404 && revokedPng.status === 404);
  check('Public scan logging does not log unavailable products', await QRScanEventModel.countDocuments({ productId: acceptance.product._id, publicId }) === 1);

  console.info(`QR integration checks passed: ${passed}.`);
}

async function cleanup(): Promise<void> {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => error ? reject(error) : resolve());
    });
  }
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  for (const storageKey of testStorageKeys) {
    await unlink(path.join(privateUploadDirectory, storageKey)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  await mongoose.disconnect();
}

void run()
  .catch((error: unknown) => {
    console.error('QR integration tests failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
