import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import { connectToDatabase } from '../database/connect';
import {
  CarbonAssessmentModel,
  ProductModel,
  UploadedDocumentModel,
  UserModel,
} from '../models';

const passedChecks: string[] = [];
const randomKey = randomUUID();
const passwordHash = '$2b$10$phase4testonlyplaceholderhash';
const supplierEmail = `supplier-${randomKey}@example.test`;
const secondSupplierEmail = `supplier-second-${randomKey}@example.test`;
const verifierEmail = `verifier-${randomKey}@example.test`;
const createdUserIds: string[] = [];
let server: ReturnType<typeof app.listen> | undefined;

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passedChecks.push(name);
  console.info(`PASS ${name}`);
}

async function request(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    formData?: FormData;
  } = {},
): Promise<{ status: number; body: Record<string, unknown> | null; blob?: Blob }> {
  const response = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.formData
      ? { body: options.formData }
      : options.body
        ? { body: JSON.stringify(options.body) }
        : {}),
  });
  if (response.status === 200 && route.includes('/documents/')) {
    return { status: response.status, body: null, blob: await response.blob() };
  }
  if (response.status === 204) return { status: response.status, body: null };
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

function accessToken(userId: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'ORGANIZATION_ADMIN'): string {
  return jwt.sign({ role }, config.jwtSecret, { subject: userId, expiresIn: '10m' });
}

async function createAccount(fullName: string, email: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER') {
  const user = await UserModel.create({
    fullName,
    email,
    passwordHash,
    role,
    accountStatus: 'APPROVED',
  });
  createdUserIds.push(user.id);
  return user;
}

async function run(): Promise<void> {
  const databaseName = new URL(config.mongodbUri).pathname.replace(/^\//, '');
  if (!databaseName.includes('phase4-test')) {
    throw new Error('Use an isolated MONGODB_URI whose database name contains "phase4-test".');
  }

  await connectToDatabase();
  const supplier = await createAccount('Phase 4 Supplier', supplierEmail, 'SUPPLIER');
  const secondSupplier = await createAccount('Other Supplier', secondSupplierEmail, 'SUPPLIER');
  const verifier = await createAccount('Phase 4 Verifier', verifierEmail, 'THIRD_PARTY_VERIFIER');
  const admin = await UserModel.create({
    fullName: 'Phase 4 Admin',
    email: `admin-${randomKey}@example.test`,
    passwordHash,
    role: 'ORGANIZATION_ADMIN',
    accountStatus: 'APPROVED',
  });
  createdUserIds.push(admin.id);
  const supplierToken = accessToken(supplier.id, 'SUPPLIER');
  const secondSupplierToken = accessToken(secondSupplier.id, 'SUPPLIER');
  const verifierToken = accessToken(verifier.id, 'THIRD_PARTY_VERIFIER');
  const adminToken = accessToken(admin.id, 'ORGANIZATION_ADMIN');

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine API test port.');
  const api = `http://127.0.0.1:${address.port}/api`;

  const unauthenticated = await request(api, '/supplier/products');
  check('Supplier API rejects requests without a JWT', unauthenticated.status === 401);
  const forbiddenVerifier = await request(api, '/supplier/products', { token: verifierToken });
  check('Non-supplier roles cannot access supplier APIs', forbiddenVerifier.status === 403);
  const forbiddenAdmin = await request(api, '/supplier/products', { token: adminToken });
  check('Organization Admin cannot access supplier APIs', forbiddenAdmin.status === 403);

  const emptyProfile = await request(api, '/supplier/profile', { token: supplierToken });
  check('Supplier can read their empty company profile', emptyProfile.status === 200 && emptyProfile.body?.['profile'] === null);
  const profile = await request(api, '/supplier/profile', {
    method: 'PUT',
    token: supplierToken,
    body: {
      companyName: 'Phase 4 Test Co',
      registrationNumber: 'TEST-004',
      description: 'Supplier profile for integration testing.',
      businessCategory: 'Textiles',
      address: '1 Test Street',
      contactPerson: 'Test Supplier',
      contactEmail: supplierEmail,
      contactPhone: '+1 555 0100',
      website: 'https://example.test',
      userId: secondSupplier.id,
    },
  });
  check('Supplier creates their own company profile', profile.status === 200);
  const ownProfile = await request(api, '/supplier/profile', { token: supplierToken });
  const otherProfile = await request(api, '/supplier/profile', { token: secondSupplierToken });
  check('Company profile remains scoped to its supplier', ownProfile.body?.['profile'] !== null && otherProfile.body?.['profile'] === null);

  const createProduct = await request(api, '/supplier/products', {
    method: 'POST',
    token: supplierToken,
    body: {
      name: 'Test Recycled Cotton Tee',
      description: 'A sample product used only for Phase 4 integration testing.',
      category: 'Apparel',
      materials: ['cotton'],
      supplierId: secondSupplier.id,
      status: 'ACCEPTED',
    },
  });
  const storedProduct = createProduct.body?.['id']
    ? await ProductModel.findById(String(createProduct.body['id'])).lean()
    : null;
  check(
    'Supplier creates a draft product and cannot set owner or status',
    createProduct.status === 201 &&
      createProduct.body?.['status'] === 'DRAFT' &&
      !('supplierId' in (createProduct.body ?? {})) &&
      storedProduct?.supplierId.toString() === supplier.id,
  );
  const product = createProduct.body as { id: string };
  const wrongOwnerProduct = await request(api, `/supplier/products/${product.id}`, { token: secondSupplierToken });
  if (wrongOwnerProduct.status !== 404) {
    console.error('Cross-owner product request returned an unexpected response:', wrongOwnerProduct.status, wrongOwnerProduct.body);
  }
  check('Supplier cannot access another supplier product', wrongOwnerProduct.status === 404);

  const updatedProduct = await request(api, `/supplier/products/${product.id}`, {
    method: 'PUT',
    token: supplierToken,
    body: { manufacturingLocation: 'Portland, Oregon', materials: ['recycled cotton', 'organic cotton'] },
  });
  check('Supplier can edit a draft product', updatedProduct.status === 200 && updatedProduct.body?.['manufacturingLocation'] === 'Portland, Oregon');

  const claimResponse = await request(api, `/supplier/products/${product.id}/claims`, {
    method: 'POST',
    token: supplierToken,
    body: {
      title: 'Recycled material used',
      description: 'The product includes recycled cotton.',
      category: 'Materials',
      supportingExplanation: 'Material records are retained by the supplier.',
      requiresEvidence: true,
      status: 'ACCEPTED',
    },
  });
  const claim = (claimResponse.body?.['claim'] ?? {}) as { id?: string; status?: string };
  check('Supplier can add a claim that remains PENDING', claimResponse.status === 201 && claim.status === 'PENDING');
  const editedClaim = await request(api, `/supplier/products/${product.id}/claims/${claim.id}`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      supportingExplanation: 'Updated supplier explanation.',
      status: 'ACCEPTED',
    },
  });
  check(
    'Supplier can edit a claim without changing its verification status',
    editedClaim.status === 200 && (editedClaim.body?.['claim'] as { status?: string } | undefined)?.status === 'PENDING',
  );

  const missingEvidenceProduct = await request(api, '/supplier/products', {
    method: 'POST',
    token: supplierToken,
    body: { name: 'Incomplete product', description: 'No evidence yet.', category: 'Apparel' },
  });
  const missingEvidenceId = String(missingEvidenceProduct.body?.['id']);
  await request(api, `/supplier/products/${missingEvidenceId}/claims`, {
    method: 'POST',
    token: supplierToken,
    body: {
      title: 'Evidence required',
      description: 'A claim without supporting documentation.',
      category: 'Materials',
      supportingExplanation: 'Evidence has not been uploaded.',
      requiresEvidence: true,
    },
  });
  const incompleteSubmission = await request(api, `/supplier/products/${missingEvidenceId}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  check('Submission is blocked when required evidence is missing', incompleteSubmission.status === 400);

  const invalidFileForm = new FormData();
  invalidFileForm.append('category', 'Certificate');
  invalidFileForm.append('claimId', claim.id ?? '');
  invalidFileForm.append('file', new Blob(['not a PDF'], { type: 'application/pdf' }), 'fake.pdf');
  const invalidFile = await request(api, `/supplier/products/${product.id}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData: invalidFileForm,
  });
  check('Upload rejects files whose content does not match the MIME type', invalidFile.status === 400);

  const oversizedForm = new FormData();
  oversizedForm.append('category', 'Oversized test file');
  oversizedForm.append(
    'file',
    new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'application/pdf' }),
    'oversized.pdf',
  );
  const oversizedFile = await request(api, `/supplier/products/${product.id}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData: oversizedForm,
  });
  check('Upload rejects documents larger than 5 MB', oversizedFile.status === 413);

  const imageForm = new FormData();
  imageForm.append('category', 'Product image');
  imageForm.append('kind', 'PRODUCT_IMAGE');
  imageForm.append('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], { type: 'image/jpeg' }), 'shirt.jpeg');
  const productImage = await request(api, `/supplier/products/${product.id}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData: imageForm,
  });
  check('Supplier can upload an allowed JPEG product image', productImage.status === 201);

  const evidenceForm = new FormData();
  evidenceForm.append('category', 'Material certificate');
  evidenceForm.append('claimId', claim.id ?? '');
  evidenceForm.append('file', new Blob(['%PDF-1.4\nPhase 4 test evidence\n%%EOF'], { type: 'application/pdf' }), 'certificate.pdf');
  const uploadResponse = await request(api, `/supplier/products/${product.id}/documents`, {
    method: 'POST',
    token: supplierToken,
    formData: evidenceForm,
  });
  const uploaded = (uploadResponse.body?.['document'] ?? {}) as { id?: string; storageKey?: string };
  check('Supplier uploads private supporting evidence and no storage path is returned', uploadResponse.status === 201 && typeof uploaded.id === 'string' && !('storageKey' in uploaded));
  const documentId = uploaded.id ?? '';
  const downloaded = await request(api, `/supplier/documents/${documentId}`, { token: supplierToken });
  check('Supplier can download their own document through a protected API', downloaded.status === 200 && (await downloaded.blob?.text())?.includes('Phase 4 test evidence') === true);
  const otherSupplierDownload = await request(api, `/supplier/documents/${documentId}`, { token: secondSupplierToken });
  check('Supplier cannot download another supplier document', otherSupplierDownload.status === 404);

  const submitted = await request(api, `/supplier/products/${product.id}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  const submissionError = submitted.body?.['error'] as { code?: string } | undefined;
  check(
    'Submission requires the product-linked carbon assessment',
    submitted.status === 409 && submissionError?.code === 'CARBON_ASSESSMENT_REQUIRED',
  );
  const carbonInput = {
    productionBatchId: `supplier-test-${randomKey}`,
    reportingPeriodStart: '2025-01-01',
    reportingPeriodEnd: '2025-12-31',
    productionQuantity: 100,
    productionUnit: 'piece',
    manufacturingLocation: 'Portland, Oregon',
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
  };
  const attachedCarbon = await request(api, `/supplier/products/${product.id}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: carbonInput,
  });
  const firstAssessment = attachedCarbon.body?.['assessment'] as { id?: string; productId?: string } | undefined;
  const updatedCarbon = await request(api, `/supplier/products/${product.id}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: { ...carbonInput, productionBatchId: `${carbonInput.productionBatchId}-updated` },
  });
  const updatedAssessment = updatedCarbon.body?.['assessment'] as { id?: string; productId?: string } | undefined;
  const displayedCarbon = await request(api, `/supplier/products/${product.id}/carbon`, { token: supplierToken });
  const displayedAssessment = displayedCarbon.body?.['assessment'] as { id?: string; productId?: string } | undefined;
  check(
    'Save and attach links the selected product and repeat saves update one assessment',
    attachedCarbon.status === 200 &&
      updatedCarbon.status === 200 &&
      firstAssessment?.productId === product.id &&
      updatedAssessment?.productId === product.id &&
      firstAssessment?.id === updatedAssessment?.id &&
      (await CarbonAssessmentModel.countDocuments({ productId: product.id, supplierId: supplier.id })) === 1,
  );
  check(
    'Product carbon details retrieve the persisted linked assessment',
    displayedCarbon.status === 200 &&
      displayedAssessment?.id === updatedAssessment?.id &&
      displayedAssessment?.productId === product.id,
  );
  const linkedSubmission = await request(api, `/supplier/products/${product.id}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  const submittedAssessment = linkedSubmission.body?.['carbonAssessment'] as
    | { id?: string; productId?: string }
    | undefined;
  check(
    'Supplier submission includes its linked carbon assessment for verifier review',
    linkedSubmission.status === 200 &&
      (linkedSubmission.body?.['product'] as { status?: string } | undefined)?.status === 'PENDING' &&
      submittedAssessment?.id === updatedAssessment?.id &&
      submittedAssessment?.productId === product.id &&
      !('calculation' in (submittedAssessment ?? {})),
  );
  const lockedUpdate = await request(api, `/supplier/products/${product.id}`, {
    method: 'PUT',
    token: supplierToken,
    body: { name: 'Attempt to modify submitted product' },
  });
  check('Supplier cannot modify a product while under review', lockedUpdate.status === 409);
  const lockedDelete = await request(api, `/supplier/products/${product.id}/documents/${documentId}`, {
    method: 'DELETE',
    token: supplierToken,
  });
  check('Supplier cannot remove evidence while product is submitted', lockedDelete.status === 409);
  const crossOwnerDocumentList = await request(api, `/supplier/products/${product.id}/documents`, {
    token: secondSupplierToken,
  });
  check('Supplier cannot list another supplier product documents', crossOwnerDocumentList.status === 404);

  const adminProducts = await request(api, '/admin/products', { token: adminToken });
  const adminProductRows = adminProducts.body as unknown as Array<{ id: string; status: string }>;
  check('Admin monitoring sees the submitted product without decision controls', adminProducts.status === 200 && adminProductRows.some((row) => row.id === product.id && row.status === 'PENDING'));

  const deleteDraft = await request(api, `/supplier/products/${missingEvidenceId}`, {
    method: 'DELETE',
    token: supplierToken,
  });
  check('Supplier can delete a draft product', deleteDraft.status === 204);
  const decisionEndpoint = await request(api, `/supplier/products/${product.id}/verify`, {
    method: 'POST',
    token: supplierToken,
    body: { status: 'ACCEPTED' },
  });
  check('Supplier has no product verification decision endpoint', decisionEndpoint.status === 404);
  const claimDecisionEndpoint = await request(api, `/supplier/products/${product.id}/claims/${claim.id}/verify`, {
    method: 'POST',
    token: supplierToken,
    body: { status: 'ACCEPTED' },
  });
  check('Supplier has no sustainability claim decision endpoint', claimDecisionEndpoint.status === 404);
  const adminDecisionEndpoint = await request(api, `/admin/products/${product.id}/approve`, {
    method: 'PATCH',
    token: adminToken,
    body: {},
  });
  check('Organization Admin has no product approval/verification action', adminDecisionEndpoint.status === 404);

  console.info(`Completed ${passedChecks.length} supplier integration checks.`);
}

async function cleanup(): Promise<void> {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => error ? reject(error) : resolve());
    });
  }
  if (mongoose.connection.readyState === 1) {
    const storedDocuments = await UploadedDocumentModel.find({ supplierId: { $in: createdUserIds } })
      .select('storageKey')
      .lean();
    for (const document of storedDocuments) {
      const filePath = path.join(privateUploadDirectory, document.storageKey);
      await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}

void run()
  .catch((error: unknown) => {
    console.error('Supplier integration tests failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
