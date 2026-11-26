import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import { connectToDatabase } from '../database/connect';
import {
  ProductModel,
  SustainabilityClaimModel,
  UploadedDocumentModel,
  UserModel,
  VerificationRecordModel,
} from '../models';

const randomKey = randomUUID();
const passwordHash = '$2b$10$phase5testonlyplaceholderhash';
const testUserIds: string[] = [];
const testStorageKeys: string[] = [];
let server: ReturnType<typeof app.listen> | undefined;
let passed = 0;

function check(name: string, condition: boolean): void {
  assert.equal(condition, true, name);
  passed++;
  console.info(`PASS ${name}`);
}

async function request(
  apiUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> | null; text?: string }> {
  const response = await fetch(`${apiUrl}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (response.status === 204) return { status: 204, body: null };
  if (route.includes('/documents/') && response.ok) {
    return { status: response.status, body: null, text: await response.text() };
  }
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

function token(userId: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'ORGANIZATION_ADMIN' | 'SUSTAINABILITY_MANAGER'): string {
  return jwt.sign({ role }, config.jwtSecret, { subject: userId, expiresIn: '10m' });
}

async function makeUser(name: string, role: 'SUPPLIER' | 'THIRD_PARTY_VERIFIER' | 'ORGANIZATION_ADMIN' | 'SUSTAINABILITY_MANAGER') {
  const user = await UserModel.create({
    fullName: name,
    email: `${role.toLowerCase()}-${randomUUID()}@example.test`,
    passwordHash,
    role,
    accountStatus: 'APPROVED',
    companyName: role === 'SUPPLIER' ? 'Phase 5 Example Supplier' : undefined,
  });
  testUserIds.push(user.id);
  return user;
}

async function makeProduct(
  supplierId: string,
  name: string,
  claimTitles: string[],
  status: 'PENDING' | 'UNDER_REVIEW' = 'PENDING',
) {
  const product = await ProductModel.create({
    supplierId,
    name,
    description: `${name} verification test description.`,
    category: 'Test category',
    materials: ['recycled material'],
    manufacturingLocation: 'Test location',
    manufacturingProcess: 'Test manufacturing process',
    productionDetails: 'Test production details',
    claimIds: [],
    documentIds: [],
    status,
    submittedAt: new Date(),
  });
  const claims = await Promise.all(
    claimTitles.map((title) =>
      SustainabilityClaimModel.create({
        supplierId,
        productId: product._id,
        title,
        description: `${title} claim description`,
        category: 'Materials',
        supportingExplanation: 'Supplier explanation for verification.',
        requiresEvidence: true,
        evidenceDocumentIds: [],
        status: 'PENDING',
        decisionHistory: [],
      }),
    ),
  );
  product.claimIds = claims.map((claim) => claim._id);
  await product.save();
  return { product, claims };
}

async function run(): Promise<void> {
  const databaseName = new URL(config.mongodbUri).pathname.replace(/^\//, '');
  if (!databaseName.includes('phase5-test')) {
    throw new Error('Use an isolated MONGODB_URI whose database name contains "phase5-test".');
  }

  await connectToDatabase();
  const supplier = await makeUser('Phase 5 Supplier', 'SUPPLIER');
  const verifier = await makeUser('Phase 5 Verifier', 'THIRD_PARTY_VERIFIER');
  const admin = await makeUser('Phase 5 Admin', 'ORGANIZATION_ADMIN');
  const manager = await makeUser('Phase 5 Manager', 'SUSTAINABILITY_MANAGER');
  const supplierToken = token(supplier.id, 'SUPPLIER');
  const verifierToken = token(verifier.id, 'THIRD_PARTY_VERIFIER');
  const adminToken = token(admin.id, 'ORGANIZATION_ADMIN');
  const managerToken = token(manager.id, 'SUSTAINABILITY_MANAGER');

  const acceptedFixture = await makeProduct(supplier.id, 'Product for acceptance', ['Accepted claim one', 'Accepted claim two']);
  const rejectedFixture = await makeProduct(supplier.id, 'Product for rejection', ['Rejected product claim'], 'UNDER_REVIEW');
  const revisionFixture = await makeProduct(supplier.id, 'Product for revision', ['Revision claim']);

  const documentStorageKey = `phase5-${randomKey}.pdf`;
  testStorageKeys.push(documentStorageKey);
  await mkdir(privateUploadDirectory, { recursive: true });
  await writeFile(path.join(privateUploadDirectory, documentStorageKey), '%PDF-1.4\nPhase 5 protected document\n%%EOF', { flag: 'wx' });
  const evidence = await UploadedDocumentModel.create({
    supplierId: supplier.id,
    productId: acceptedFixture.product._id,
    claimId: acceptedFixture.claims[0]._id,
    fileName: 'evidence.pdf',
    contentType: 'application/pdf',
    storageKey: documentStorageKey,
    size: 44,
    category: 'Material certificate',
    kind: 'EVIDENCE',
  });
  acceptedFixture.product.documentIds.push(evidence._id);
  acceptedFixture.claims[0].evidenceDocumentIds.push(evidence._id);
  await Promise.all([acceptedFixture.product.save(), acceptedFixture.claims[0].save()]);
  const revisionEvidenceKey = `phase5-revision-${randomKey}.pdf`;
  testStorageKeys.push(revisionEvidenceKey);
  await writeFile(path.join(privateUploadDirectory, revisionEvidenceKey), '%PDF-1.4\nRevision supporting evidence\n%%EOF', { flag: 'wx' });
  const revisionEvidence = await UploadedDocumentModel.create({
    supplierId: supplier.id,
    productId: revisionFixture.product._id,
    claimId: revisionFixture.claims[0]._id,
    fileName: 'revision-evidence.pdf',
    contentType: 'application/pdf',
    storageKey: revisionEvidenceKey,
    size: 45,
    category: 'Material certificate',
    kind: 'EVIDENCE',
  });
  revisionFixture.product.documentIds.push(revisionEvidence._id);
  revisionFixture.claims[0].evidenceDocumentIds.push(revisionEvidence._id);
  await Promise.all([revisionFixture.product.save(), revisionFixture.claims[0].save()]);

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine API test port.');
  const api = `http://127.0.0.1:${address.port}/api`;

  const missingToken = await request(api, '/verifier/products');
  check('Verifier API rejects requests without a token', missingToken.status === 401);
  for (const [role, authToken] of [
    ['Supplier', supplierToken],
    ['Organization Admin', adminToken],
    ['Sustainability Manager', managerToken],
  ] as const) {
    const denied = await request(api, '/verifier/products', { token: authToken });
    check(`${role} cannot access verifier APIs`, denied.status === 403);
  }

  const dashboard = await request(api, '/verifier/dashboard', { token: verifierToken });
  const dashboardCounts = dashboard.body?.['counts'] as { totalSubmitted?: number; pendingReviews?: number } | undefined;
  check(
    'Verifier dashboard reports actual submitted products',
    dashboard.status === 200 && (dashboardCounts?.totalSubmitted ?? 0) >= 3 && (dashboardCounts?.pendingReviews ?? 0) >= 2,
  );
  const queue = await request(api, '/verifier/products?status=PENDING', { token: verifierToken });
  const queueRows = queue.body as unknown as Array<{ id: string }>;
  check('Verifier can see submitted products in the pending queue', queue.status === 200 && queueRows.some((row) => row.id === acceptedFixture.product.id));
  const reviewQueue = await request(api, '/verifier/products?status=REVIEW_QUEUE', { token: verifierToken });
  const reviewQueueRows = reviewQueue.body as unknown as Array<{ id: string; status: string }>;
  check(
    'Pending reviews includes both unstarted and in-progress submissions',
    reviewQueue.status === 200 &&
      reviewQueueRows.some((row) => row.id === acceptedFixture.product.id && row.status === 'PENDING') &&
      reviewQueueRows.some((row) => row.id === rejectedFixture.product.id && row.status === 'UNDER_REVIEW'),
  );
  const invalidFilter = await request(api, '/verifier/products?status=DRAFT', { token: verifierToken });
  check('Verifier queue rejects draft and invalid status filters', invalidFilter.status === 400);

  const details = await request(api, `/verifier/products/${acceptedFixture.product.id}`, { token: verifierToken });
  const detailBody = details.body as { status?: string; supplier?: { companyName?: string }; documents?: Array<{ id: string; storageKey?: string }> } | null;
  check('Opening a pending product starts its review', details.status === 200 && detailBody?.status === 'UNDER_REVIEW');
  check('Review details include supplier identity and evidence metadata only', details.status === 200 && detailBody?.supplier?.companyName === supplier.companyName && detailBody?.documents?.some((document) => document.id === evidence.id && !('storageKey' in document)) === true);
  const documentDownload = await request(api, `/verifier/documents/${evidence.id}`, { token: verifierToken });
  check('Verifier can open a protected product evidence document', documentDownload.status === 200 && documentDownload.text?.includes('Phase 5 protected document') === true);

  const missingClaimReason = await request(api, `/verifier/products/${acceptedFixture.product.id}/claims/${acceptedFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'REJECTED' },
  });
  check('Claim rejection requires a reason', missingClaimReason.status === 400);
  const invalidClaimDecision = await request(api, `/verifier/products/${acceptedFixture.product.id}/claims/${acceptedFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'APPROVED' },
  });
  check('Invalid claim decisions are rejected', invalidClaimDecision.status === 400);

  const acceptClaim = await request(api, `/verifier/products/${acceptedFixture.product.id}/claims/${acceptedFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Evidence and supplier explanation reviewed.' },
  });
  check('Verifier can accept an individual sustainability claim', acceptClaim.status === 200 && (acceptClaim.body?.['claim'] as { status?: string } | undefined)?.status === 'ACCEPTED');
  const duplicateClaimDecision = await request(api, `/verifier/products/${acceptedFixture.product.id}/claims/${acceptedFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'REJECTED', remarks: 'Attempt to change decision.' },
  });
  check('Duplicate claim decisions are rejected', duplicateClaimDecision.status === 409);

  const blockedAccept = await request(api, `/verifier/products/${acceptedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'ACCEPTED' },
  });
  check('Product acceptance is blocked until every claim is accepted', blockedAccept.status === 409);

  const acceptOtherClaim = await request(api, `/verifier/products/${acceptedFixture.product.id}/claims/${acceptedFixture.claims[1].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Second claim checked against supplied documents.' },
  });
  check('A pending claim can be accepted after review', acceptOtherClaim.status === 200);
  const savedAcceptedClaim = await SustainabilityClaimModel.findById(acceptedFixture.claims[0]._id).lean();
  check(
    'Claim acceptance records verifier identity and decision time',
    savedAcceptedClaim?.status === 'ACCEPTED' &&
      savedAcceptedClaim.decisionHistory?.at(-1)?.verifierId.toString() === verifier.id &&
      savedAcceptedClaim.decisionHistory?.at(-1)?.decidedAt instanceof Date,
  );

  const acceptProduct = await request(api, `/verifier/products/${acceptedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Product information and all claims are supported.' },
  });
  check('Verifier can accept a fully reviewed product', acceptProduct.status === 200 && (acceptProduct.body?.['product'] as { status?: string } | undefined)?.status === 'ACCEPTED');
  const duplicateProductDecision = await request(api, `/verifier/products/${acceptedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'REJECTED', remarks: 'Conflicting duplicate decision.' },
  });
  check('Duplicate overall product decisions are rejected', duplicateProductDecision.status === 409);
  const acceptanceRecord = await VerificationRecordModel.findOne({ productId: acceptedFixture.product._id }).lean();
  check('Overall acceptance creates an append-only history record', acceptanceRecord?.decision === 'ACCEPTED' && acceptanceRecord.verifierId.toString() === verifier.id);

  const rejectProductDetails = await request(api, `/verifier/products/${rejectedFixture.product.id}`, { token: verifierToken });
  check('Verifier can review a product already marked UNDER_REVIEW', rejectProductDetails.status === 200 && (rejectProductDetails.body as { status?: string } | null)?.status === 'UNDER_REVIEW');
  const missingProductReason = await request(api, `/verifier/products/${rejectedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'REJECTED' },
  });
  check('Overall product rejection requires remarks', missingProductReason.status === 400);
  const rejectedClaim = await request(api, `/verifier/products/${rejectedFixture.product.id}/claims/${rejectedFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'REJECTED', remarks: 'Claim evidence was not sufficient.' },
  });
  const rejectProduct = await request(api, `/verifier/products/${rejectedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'REJECTED', remarks: 'Required product evidence is incomplete.' },
  });
  const savedRejectedClaim = await SustainabilityClaimModel.findById(rejectedFixture.claims[0]._id).lean();
  check('Verifier can reject a claim with remarks, verifier identity and decision time', rejectedClaim.status === 200 && savedRejectedClaim?.status === 'REJECTED' && savedRejectedClaim.decisionHistory?.at(-1)?.verifierId.toString() === verifier.id && savedRejectedClaim.decisionHistory?.at(-1)?.decidedAt instanceof Date);
  check('Verifier can reject an overall product with recorded remarks', rejectProduct.status === 200 && (rejectProduct.body?.['product'] as { status?: string } | undefined)?.status === 'REJECTED');
  const supplierSeesRejection = await request(api, `/supplier/products/${rejectedFixture.product.id}`, { token: supplierToken });
  const rejectedSupplierProduct = supplierSeesRejection.body as { status?: string; verifierRemarks?: string } | null;
  const acceptedSupplierProduct = await request(api, `/supplier/products/${acceptedFixture.product.id}`, { token: supplierToken });
  check('Supplier sees rejection reason and accepted product status', rejectedSupplierProduct?.status === 'REJECTED' && rejectedSupplierProduct.verifierRemarks?.includes('incomplete') === true && (acceptedSupplierProduct.body as { status?: string } | null)?.status === 'ACCEPTED');
  const acceptedEdit = await request(api, `/supplier/products/${acceptedFixture.product.id}`, {
    method: 'PUT',
    token: supplierToken,
    body: { name: 'Attempt to edit accepted product' },
  });
  check('Supplier cannot edit accepted or rejected products', acceptedEdit.status === 409);

  const startedReview = await request(api, `/verifier/products/${revisionFixture.product.id}/start-review`, {
    method: 'POST',
    token: verifierToken,
    body: {},
  });
  check('Verifier can explicitly start a pending product review', startedReview.status === 200 && (startedReview.body?.['product'] as { status?: string } | undefined)?.status === 'UNDER_REVIEW');
  const revisionDetails = await request(api, `/verifier/products/${revisionFixture.product.id}`, { token: verifierToken });
  check('Verifier can open a product to request revisions', revisionDetails.status === 200 && (revisionDetails.body as { status?: string } | null)?.status === 'UNDER_REVIEW');
  const revisionClaim = await request(api, `/verifier/products/${revisionFixture.product.id}/claims/${revisionFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'NEEDS_REVISION', remarks: 'Upload a certificate that identifies the recycled material percentage.' },
  });
  const revisionProduct = await request(api, `/verifier/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'REVISION_REQUIRED', remarks: 'Please update the claim explanation and provide verifiable material evidence.' },
  });
  check('Verifier can request claim and overall product revisions', revisionClaim.status === 200 && revisionProduct.status === 200 && (revisionProduct.body?.['product'] as { status?: string } | undefined)?.status === 'REVISION_REQUIRED');

  const supplierSeesRevision = await request(api, `/supplier/products/${revisionFixture.product.id}`, { token: supplierToken });
  const supplierRevisionBody = supplierSeesRevision.body as { status?: string; verifierRemarks?: string; claims?: Array<{ status: string }> } | null;
  check('Supplier sees revision status and verifier remarks', supplierSeesRevision.status === 200 && supplierRevisionBody?.status === 'REVISION_REQUIRED' && supplierRevisionBody.verifierRemarks?.includes('Please update') === true);
  const revisionCarbon = await request(api, `/supplier/products/${revisionFixture.product.id}/carbon`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      productionBatchId: `phase5-revision-${randomKey}`,
      reportingPeriodStart: '2025-01-01',
      reportingPeriodEnd: '2025-12-31',
      productionQuantity: 0,
      productionUnit: 'unit',
      manufacturingLocation: 'Test location',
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
    },
  });
  check('Supplier attaches carbon assessment before product resubmission', revisionCarbon.status === 200);
  const supplierEditsRevision = await request(api, `/supplier/products/${revisionFixture.product.id}`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      name: 'Updated product name after verifier feedback',
      productionDetails: 'Updated supplier details after verifier feedback.',
    },
  });
  const supplierRevisesClaim = await request(api, `/supplier/products/${revisionFixture.product.id}/claims/${revisionFixture.claims[0].id}`, {
    method: 'PUT',
    token: supplierToken,
    body: {
      description: 'Updated claim description with source specification.',
      supportingExplanation: 'Updated evidence details submitted for a new review.',
    },
  });
  check('Supplier can update a product and claim after revision is requested', supplierEditsRevision.status === 200 && supplierRevisesClaim.status === 200);

  const claimDecisionBySupplier = await request(api, `/verifier/products/${revisionFixture.product.id}/claims/${revisionFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: supplierToken,
    body: { decision: 'ACCEPTED' },
  });
  const decisionByAdmin = await request(api, `/verifier/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'ACCEPTED' },
  });
  const decisionByManager = await request(api, `/verifier/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: managerToken,
    body: { decision: 'ACCEPTED' },
  });
  check('Supplier, Admin and Sustainability Manager cannot make verifier decisions', claimDecisionBySupplier.status === 403 && decisionByAdmin.status === 403 && decisionByManager.status === 403);
  const adminOwnDecisionRoute = await request(api, `/admin/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'ACCEPTED' },
  });
  check('Organization Admin has no product decision route', adminOwnDecisionRoute.status === 404);
  const supplierDecisionRoute = await request(api, `/supplier/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: supplierToken,
    body: { decision: 'ACCEPTED' },
  });
  check('Supplier has no product decision route', supplierDecisionRoute.status === 404);

  const resubmission = await request(api, `/supplier/products/${revisionFixture.product.id}/submit`, {
    method: 'POST',
    token: supplierToken,
    body: {},
  });
  const submittedCarbon = resubmission.body?.['carbonAssessment'] as { productId?: string } | undefined;
  const resetClaim = await SustainabilityClaimModel.findById(revisionFixture.claims[0]._id).lean();
  if (
    resubmission.status !== 200 ||
    (resubmission.body?.['product'] as { status?: string } | undefined)?.status !== 'PENDING' ||
    submittedCarbon?.productId !== revisionFixture.product.id ||
    resetClaim?.status !== 'PENDING' ||
    resetClaim.decisionHistory?.length !== 1
  ) {
    console.error('Resubmission state:', resubmission.status, resubmission.body, resetClaim?.status, resetClaim?.decisionHistory?.length);
  }
  check('Supplier resubmits the linked carbon assessment while claim review resets and history remains', resubmission.status === 200 && submittedCarbon?.productId === revisionFixture.product.id && (resubmission.body?.['product'] as { status?: string } | undefined)?.status === 'PENDING' && resetClaim?.status === 'PENDING' && resetClaim.decisionHistory?.length === 1);
  const secondRevisionReview = await request(api, `/verifier/products/${revisionFixture.product.id}`, { token: verifierToken });
  const reAcceptedClaim = await request(api, `/verifier/products/${revisionFixture.product.id}/claims/${revisionFixture.claims[0].id}/decision`, {
    method: 'PATCH',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Revised evidence accepted.' },
  });
  const reAcceptedProduct = await request(api, `/verifier/products/${revisionFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'ACCEPTED', remarks: 'Revision resolved and evidence accepted.' },
  });
  check('Supplier resubmission starts a new review and can be accepted', secondRevisionReview.status === 200 && reAcceptedClaim.status === 200 && reAcceptedProduct.status === 200);
  const revisionHistory = await request(api, '/verifier/history', { token: verifierToken });
  const historyRows = revisionHistory.body as unknown as Array<{ id: string; productId: string; decision: string }>;
  check('Verification history preserves both revision and resubmission decisions', revisionHistory.status === 200 && historyRows.filter((record) => record.productId === revisionFixture.product.id).length === 2);
  const revisionRecord = historyRows.find((record) => record.productId === revisionFixture.product.id && record.decision === 'REVISION_REQUIRED');
  const recordDetails = revisionRecord
    ? await request(api, `/verifier/history/${revisionRecord.id}`, { token: verifierToken })
    : { status: 0, body: null };
  check('Verifier can view a complete previous decision record', recordDetails.status === 200 && (recordDetails.body?.['claimDecisions'] as unknown[] | undefined)?.length === 1);
  check(
    'Historical product name remains unchanged after supplier edits and resubmits',
    (recordDetails.body?.['productName'] as string | undefined) === 'Product for revision',
  );

  const invalidOverallDecision = await request(api, `/verifier/products/${rejectedFixture.product.id}/decision`, {
    method: 'POST',
    token: verifierToken,
    body: { decision: 'PENDING' },
  });
  check('Invalid overall decisions are rejected', invalidOverallDecision.status === 400);
  const adminMonitor = await request(api, '/admin/products', { token: adminToken });
  check('Admin retains read-only product monitoring', adminMonitor.status === 200);
  const wrongRoleDoc = await request(api, `/verifier/documents/${evidence.id}`, { token: managerToken });
  check('Non-verifier cannot access protected verification documents', wrongRoleDoc.status === 403);

  console.info(`Verifier integration checks passed: ${passed}.`);
}

async function cleanup(): Promise<void> {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => error ? reject(error) : resolve());
    });
  }
  if (mongoose.connection.readyState === 1) {
    for (const storageKey of testStorageKeys) {
      await unlink(path.join(privateUploadDirectory, storageKey)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}

void run()
  .catch((error: unknown) => {
    console.error('Verifier integration tests failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });
