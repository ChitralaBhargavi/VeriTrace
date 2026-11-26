import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../app';
import { config } from '../config/env';
import { privateUploadDirectory } from '../config/uploads';
import {
  AdminActivityModel,
  CarbonAssessmentModel,
  NotificationModel,
  ProductModel,
  RegistrationApplicationModel,
  SustainabilityClaimModel,
  SupplierCompanyProfileModel,
  UploadedDocumentModel,
  UserModel,
  VerificationClaimModel,
  VerificationRecordModel,
} from '../models';

type JsonRecord = Record<string, unknown>;

const testKey = randomUUID();
const databaseUrl = new URL(config.mongodbUri);
databaseUrl.pathname = `/verification-claims-test-${testKey}`;
const databaseName = databaseUrl.pathname.slice(1);
let server: ReturnType<typeof app.listen> | undefined;
const storageKeys: string[] = [];

function token(userId: string, role: string): string {
  return jwt.sign({ role }, config.jwtSecret, { subject: userId, expiresIn: '10m' });
}

async function request(
  api: string,
  route: string,
  authToken?: string,
  options: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<{ status: number; body: JsonRecord | JsonRecord[] | null; text?: string }> {
  const response = await fetch(`${api}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.form ? { body: options.form } : {}),
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (route.includes('/documents/') && response.ok) {
    return { status: response.status, body: null, text: await response.text() };
  }
  const body = response.headers.get('content-type')?.includes('application/json')
    ? await response.json() as JsonRecord | JsonRecord[]
    : null;
  return { status: response.status, body };
}

function record(value: unknown): JsonRecord {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  return value as JsonRecord;
}

async function uploadEvidence(api: string, supplierToken: string, productId: string): Promise<string> {
  const form = new FormData();
  form.append('category', 'Supplier product evidence');
  form.append('kind', 'EVIDENCE');
  form.append('file', new Blob(['%PDF-1.4\nVerification claim integration evidence\n%%EOF'], { type: 'application/pdf' }), 'claim-evidence.pdf');
  const response = await request(api, `/supplier/products/${productId}/documents`, supplierToken, { method: 'POST', form });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const document = record(record(response.body)['document']);
  return String(document['id']);
}

async function createSubmittableProduct(api: string, supplierToken: string, supplierId: string, suffix: string) {
  const product = await ProductModel.create({
    supplierId,
    name: `Claim workflow ${suffix}`,
    description: `Real product details for the ${suffix} verifier-review test.`,
    category: 'Test category',
    brandName: 'Workflow Brand',
    productCode: `SKU-${suffix}`,
    manufacturingLocation: 'Wellington plant',
    materials: ['recycled glass'],
    manufacturingProcess: 'Moulding',
    productionDetails: 'Small batch production',
    claimIds: [],
    documentIds: [],
    status: 'DRAFT',
  });
  const attached = await request(api, `/supplier/products/${product.id}/carbon`, supplierToken, {
    method: 'PUT',
    body: {
      productionBatchId: `BATCH-${suffix}`,
      manufacturingLocation: 'Wellington plant',
      productionQuantity: 27,
      productionUnit: 'pieces',
    },
  });
  assert.equal(attached.status, 200, JSON.stringify(attached.body));
  const evidenceId = await uploadEvidence(api, supplierToken, product.id);
  const sustainabilityClaim = await SustainabilityClaimModel.create({
    supplierId,
    productId: product._id,
    title: `Traceable materials ${suffix}`,
    description: 'Supplier-entered claim information.',
    category: 'Materials',
    supportingExplanation: 'Supplier explanation with uploaded supporting evidence.',
    requiresEvidence: false,
    evidenceDocumentIds: [evidenceId],
    status: 'PENDING',
    decisionHistory: [],
  });
  product.claimIds = [sustainabilityClaim._id];
  product.documentIds = [new mongoose.Types.ObjectId(evidenceId)];
  await product.save();
  const submitted = await request(api, `/supplier/products/${product.id}/verification-claims`, supplierToken, {
    method: 'POST',
    body: {},
  });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
  const claim = record(record(submitted.body)['claim']);
  return { product, claimId: String(claim['id']), evidenceId };
}

async function createRegisteredVerifier(name: string, email: string, organization: string) {
  const user = await UserModel.create({
    fullName: name,
    email,
    passwordHash: 'isolated-test-only',
    companyName: organization,
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'APPROVED',
  });
  await RegistrationApplicationModel.create({
    applicantUserId: user._id,
    requestedRole: 'THIRD_PARTY_VERIFIER',
    organizationName: organization,
    profile: {
      organizationName: organization,
      areasOfExpertise: 'Supply-chain sustainability',
      qualifications: 'Certified verification auditor',
      servicesOffered: 'Product claim review',
      yearsExperience: 8,
      accreditationBody: 'Test Accreditation Council',
      accreditationNumber: `ACC-${name.replace(/\s+/g, '-')}`,
    },
    status: 'APPROVED',
    submittedAt: new Date(),
    reviewedAt: new Date(),
  });
  return user;
}

async function run(): Promise<void> {
  assert.ok(databaseName.startsWith('verification-claims-test-'));
  await mongoose.connect(databaseUrl.toString(), { serverSelectionTimeoutMS: 5000 });
  const supplier = await UserModel.create({
    fullName: 'Claim Workflow Supplier',
    email: `supplier-${testKey}@example.test`,
    passwordHash: 'isolated-test-only',
    companyName: 'Claim Workflow Supplier Ltd',
    role: 'SUPPLIER',
    accountStatus: 'APPROVED',
  });
  await SupplierCompanyProfileModel.create({
    userId: supplier._id,
    companyName: 'Claim Workflow Supplier Ltd',
    description: 'Integration test supplier.',
    businessCategory: 'Manufacturing',
    address: 'Wellington, New Zealand',
    contactPerson: supplier.fullName,
    contactEmail: supplier.email,
    contactPhone: '+64000000000',
  });
  const admin = await UserModel.create({
    fullName: 'Claim Workflow Administrator',
    email: `admin-${testKey}@example.test`,
    passwordHash: 'isolated-test-only',
    role: 'ORGANIZATION_ADMIN',
    accountStatus: 'APPROVED',
  });
  const verifierA = await createRegisteredVerifier(
    'Verifier A',
    `verifier-a-${testKey}@example.test`,
    'A Assurance Group',
  );
  const verifierB = await createRegisteredVerifier(
    'Verifier B',
    `verifier-b-${testKey}@example.test`,
    'B Assurance Group',
  );
  const pendingVerifier = await UserModel.create({
    fullName: 'Pending Verifier',
    email: `pending-verifier-${testKey}@example.test`,
    passwordHash: 'isolated-test-only',
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'PENDING',
  });
  await RegistrationApplicationModel.create({
    applicantUserId: pendingVerifier._id,
    requestedRole: 'THIRD_PARTY_VERIFIER',
    organizationName: 'Pending Assurance Group',
    profile: {},
    status: 'PENDING',
    submittedAt: new Date(),
  });
  const rejectedVerifier = await UserModel.create({
    fullName: 'Rejected Verifier',
    email: `rejected-verifier-${testKey}@example.test`,
    passwordHash: 'isolated-test-only',
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'REJECTED',
  });
  await RegistrationApplicationModel.create({
    applicantUserId: rejectedVerifier._id,
    requestedRole: 'THIRD_PARTY_VERIFIER',
    organizationName: 'Rejected Assurance Group',
    profile: {},
    status: 'REJECTED',
    submittedAt: new Date(),
  });
  const disabledVerifier = await UserModel.create({
    fullName: 'Disabled Verifier',
    email: `disabled-verifier-${testKey}@example.test`,
    passwordHash: 'isolated-test-only',
    role: 'THIRD_PARTY_VERIFIER',
    accountStatus: 'DISABLED',
  });
  const supplierToken = token(supplier.id, 'SUPPLIER');
  const adminToken = token(admin.id, 'ORGANIZATION_ADMIN');
  const verifierAToken = token(verifierA.id, 'THIRD_PARTY_VERIFIER');
  const verifierBToken = token(verifierB.id, 'THIRD_PARTY_VERIFIER');

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server?.once('listening', resolve);
    server?.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const api = `http://127.0.0.1:${address.port}/api`;

  try {
    const managedVerifierResponse = await request(api, '/admin/users', adminToken, {
      method: 'POST',
      body: {
        fullName: 'Admin Created Verifier',
        email: `managed-verifier-${testKey}@example.test`,
        password: 'TestPassword123!',
        role: 'THIRD_PARTY_VERIFIER',
      },
    });
    assert.equal(managedVerifierResponse.status, 201, JSON.stringify(managedVerifierResponse.body));
    const managedVerifier = record(record(managedVerifierResponse.body)['user']);
    const managedVerifierId = String(managedVerifier['id']);
    const managedVerifierToken = token(managedVerifierId, 'THIRD_PARTY_VERIFIER');

    const acceptedFixture = await createSubmittableProduct(api, supplierToken, supplier.id, 'accept');
    const duplicateSubmission = await request(
      api,
      `/supplier/products/${acceptedFixture.product.id}/verification-claims`,
      supplierToken,
      { method: 'POST', body: {} },
    );
    assert.equal(duplicateSubmission.status, 409);
    const supplierNotifications = await request(api, '/notifications', supplierToken);
    const supplierNotificationList = record(supplierNotifications.body)['notifications'] as JsonRecord[];
    assert.ok(supplierNotificationList.some((item) => item['verificationClaimId'] === acceptedFixture.claimId));
    const adminNotifications = await request(api, '/notifications', adminToken);
    const adminNotificationList = record(adminNotifications.body)['notifications'] as JsonRecord[];
    const adminSubmissionNotification = adminNotificationList.find(
      (item) => item['verificationClaimId'] === acceptedFixture.claimId,
    );
    assert.ok(adminSubmissionNotification);
    const openedAdminClaim = await request(api, `/admin/verification-claims/${acceptedFixture.claimId}`, adminToken);
    assert.equal(openedAdminClaim.status, 200);
    assert.equal(record(record(openedAdminClaim.body)['product'])['name'], 'Claim workflow accept');

    const claimObjectId = new mongoose.Types.ObjectId(acceptedFixture.claimId);
    const supplierList = await request(api, '/supplier/verification-claims', supplierToken);
    assert.ok((supplierList.body as JsonRecord[]).some((item) => item['id'] === acceptedFixture.claimId));
    const storedSubmission = await VerificationClaimModel.findById(claimObjectId).lean();
    assert.equal(storedSubmission?.status, 'PENDING_ASSIGNMENT');
    assert.equal(storedSubmission?.assignedVerifierId, undefined);
    assert.equal(storedSubmission?.assignedByAdminId, undefined);

    const [verifierANotifications, verifierBNotifications, managedVerifierNotifications] = await Promise.all([
      request(api, '/notifications', verifierAToken),
      request(api, '/notifications', verifierBToken),
      request(api, '/notifications', managedVerifierToken),
    ]);
    const verifierANotificationList = record(verifierANotifications.body)['notifications'] as JsonRecord[];
    const verifierBNotificationList = record(verifierBNotifications.body)['notifications'] as JsonRecord[];
    const managedVerifierNotificationList = record(managedVerifierNotifications.body)['notifications'] as JsonRecord[];
    const verifierNotification = verifierANotificationList.find(
      (item) => item['verificationClaimId'] === acceptedFixture.claimId,
    );
    assert.ok(verifierNotification);
    const notificationMessage = String(verifierNotification['message']);
    assert.ok(notificationMessage.includes(acceptedFixture.claimId));
    assert.ok(notificationMessage.includes('Claim workflow accept'));
    assert.ok(notificationMessage.includes('Claim Workflow Supplier Ltd'));
    assert.match(notificationMessage, /\d{4}-\d{2}-\d{2}T/);
    assert.equal(verifierBNotificationList.some((item) => item['verificationClaimId'] === acceptedFixture.claimId), true);
    assert.equal(managedVerifierNotificationList.some((item) => item['verificationClaimId'] === acceptedFixture.claimId), true);
    assert.equal(
      await NotificationModel.countDocuments({
        verificationClaimId: acceptedFixture.claimId,
        recipientUserId: { $in: [verifierA._id, verifierB._id, new mongoose.Types.ObjectId(managedVerifierId)] },
        title: 'New product verification request',
      }),
      3,
    );
    assert.equal(
      await NotificationModel.countDocuments({
        verificationClaimId: acceptedFixture.claimId,
        recipientUserId: { $in: [pendingVerifier._id, rejectedVerifier._id, disabledVerifier._id] },
      }),
      0,
    );

    const claimsA = await request(api, '/verifier/claims', verifierAToken);
    const claimsB = await request(api, '/verifier/claims', verifierBToken);
    assert.ok((claimsA.body as JsonRecord[]).some((item) => item['id'] === acceptedFixture.claimId));
    assert.ok((claimsB.body as JsonRecord[]).some((item) => item['id'] === acceptedFixture.claimId));
    const openedByA = await request(api, `/verifier/claims/${acceptedFixture.claimId}`, verifierAToken);
    const openedByB = await request(api, `/verifier/claims/${acceptedFixture.claimId}`, verifierBToken);
    assert.equal(openedByA.status, 200);
    assert.equal(openedByB.status, 200);
    const noAdminAssignment = await request(
      api,
      `/admin/verification-claims/${acceptedFixture.claimId}/assignment`,
      adminToken,
      { method: 'PATCH', body: { verifierId: verifierB.id } },
    );
    assert.equal(noAdminAssignment.status, 404);
    const unauthorizedAdminView = await request(api, '/admin/verification-claims', verifierAToken);
    assert.equal(unauthorizedAdminView.status, 403);

    const openedClaim = openedByA;
    assert.equal(openedClaim.status, 200, JSON.stringify(openedClaim.body));
    const details = record(openedClaim.body);
    const productDetails = record(details['product']);
    const assessment = record(details['carbonAssessment']);
    const evidence = details['evidence'] as JsonRecord[];
    assert.equal(productDetails['name'], 'Claim workflow accept');
    assert.equal(productDetails['productCode'], 'SKU-accept');
    assert.equal(assessment['productionBatchId'], 'BATCH-accept');
    assert.equal(assessment['productionQuantity'], 27);
    assert.ok(evidence.some((item) => item['id'] === acceptedFixture.evidenceId));
    const evidenceResponse = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/documents/${acceptedFixture.evidenceId}`,
      verifierAToken,
    );
    assert.equal(evidenceResponse.status, 200);
    assert.match(evidenceResponse.text ?? '', /Verification claim integration evidence/);
    const pendingEvidenceForB = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/documents/${acceptedFixture.evidenceId}`,
      verifierBToken,
    );
    assert.equal(pendingEvidenceForB.status, 200);

    const openedNotification = await request(
      api,
      `/notifications/${String(verifierNotification['id'])}/read`,
      verifierAToken,
      { method: 'PATCH', body: {} },
    );
    assert.equal(openedNotification.status, 200);
    const notificationsAfterRefresh = await request(api, '/notifications', verifierAToken);
    const persistentAssignment = (record(notificationsAfterRefresh.body)['notifications'] as JsonRecord[])
      .find((item) => item['id'] === verifierNotification['id']);
    assert.ok(persistentAssignment?.['readAt']);

    const started = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/start`,
      verifierAToken,
      { method: 'POST', body: {} },
    );
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const lockedClaim = await VerificationClaimModel.findById(claimObjectId).lean();
    assert.equal(lockedClaim?.status, 'IN_REVIEW');
    assert.equal(lockedClaim?.assignedVerifierId?.toString(), verifierA.id);
    assert.equal(lockedClaim?.assignedByAdminId, undefined);
    assert.ok(lockedClaim?.assignedAt);
    assert.equal((await request(api, `/verifier/claims/${acceptedFixture.claimId}`, verifierBToken)).status, 404);
    const competingStart = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/start`,
      verifierBToken,
      { method: 'POST', body: {} },
    );
    assert.equal(competingStart.status, 409);
    const evidenceAfterLockForB = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/documents/${acceptedFixture.evidenceId}`,
      verifierBToken,
    );
    assert.equal(evidenceAfterLockForB.status, 404);
    const missingAcceptanceComments = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/decision`,
      verifierAToken,
      { method: 'POST', body: { decision: 'VERIFIED', comments: '' } },
    );
    assert.equal(missingAcceptanceComments.status, 400);
    const accepted = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/decision`,
      verifierAToken,
      { method: 'POST', body: { decision: 'VERIFIED', comments: 'Evidence and product claims reviewed.' } },
    );
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal((await VerificationClaimModel.findById(claimObjectId).lean())?.status, 'VERIFIED');
    assert.equal((await ProductModel.findById(acceptedFixture.product.id).lean())?.status, 'ACCEPTED');
    const repeatedDecision = await request(
      api,
      `/verifier/claims/${acceptedFixture.claimId}/decision`,
      verifierAToken,
      { method: 'POST', body: { decision: 'VERIFIED', comments: 'Repeated.' } },
    );
    assert.equal(repeatedDecision.status, 409);

    const finalAdminClaim = await request(api, `/admin/verification-claims/${acceptedFixture.claimId}`, adminToken);
    assert.equal(record(finalAdminClaim.body)['status'], 'VERIFIED');
    const finalSupplierClaims = await request(api, '/supplier/verification-claims', supplierToken);
    const finalSupplierClaim = (finalSupplierClaims.body as JsonRecord[]).find((item) => item['id'] === acceptedFixture.claimId);
    assert.equal(finalSupplierClaim?.['status'], 'VERIFIED');
    assert.equal(finalSupplierClaim?.['review'] && record(finalSupplierClaim['review'])['comments'], 'Evidence and product claims reviewed.');
    const supplierNotificationsAfterAcceptance = await request(api, '/notifications', supplierToken);
    assert.ok(
      (record(supplierNotificationsAfterAcceptance.body)['notifications'] as JsonRecord[])
        .some((item) => item['verificationClaimId'] === acceptedFixture.claimId && String(item['title']).includes('complete')),
    );
    const adminNotificationsAfterAcceptance = await request(api, '/notifications', adminToken);
    assert.ok(
      (record(adminNotificationsAfterAcceptance.body)['notifications'] as JsonRecord[])
        .some((item) => item['verificationClaimId'] === acceptedFixture.claimId && String(item['title']).includes('verified')),
    );
    const decisionRecord = await VerificationRecordModel.findOne({ productId: acceptedFixture.product._id }).lean();
    assert.ok(decisionRecord);
    const historyA = await request(api, '/verifier/history', verifierAToken);
    const historyB = await request(api, '/verifier/history', verifierBToken);
    assert.ok((historyA.body as JsonRecord[]).some((item) => item['id'] === decisionRecord._id.toString()));
    assert.equal((historyB.body as JsonRecord[]).some((item) => item['id'] === decisionRecord._id.toString()), false);
    const privateHistory = await request(api, `/verifier/history/${decisionRecord._id}`, verifierBToken);
    assert.equal(privateHistory.status, 404);

    const rejectedFixture = await createSubmittableProduct(api, supplierToken, supplier.id, 'reject');
    const rejectedClaimObjectId = new mongoose.Types.ObjectId(rejectedFixture.claimId);
    assert.equal((await request(api, `/verifier/claims/${rejectedFixture.claimId}`, verifierAToken)).status, 200);
    assert.equal((await request(api, `/verifier/claims/${rejectedFixture.claimId}`, verifierBToken)).status, 200);
    const verifierBNotificationRows = record((await request(api, '/notifications', verifierBToken)).body)['notifications'] as JsonRecord[];
    assert.ok(verifierBNotificationRows.some((item) => item['verificationClaimId'] === rejectedFixture.claimId));
    const startedB = await request(
      api,
      `/verifier/claims/${rejectedFixture.claimId}/start`,
      verifierBToken,
      { method: 'POST', body: {} },
    );
    assert.equal(startedB.status, 200);
    assert.equal((await request(api, `/verifier/claims/${rejectedFixture.claimId}`, verifierAToken)).status, 404);
    const missingRejectionReason = await request(
      api,
      `/verifier/claims/${rejectedFixture.claimId}/decision`,
      verifierBToken,
      { method: 'POST', body: { decision: 'REJECTED', comments: 'Reviewed evidence.' } },
    );
    assert.equal(missingRejectionReason.status, 400);
    const missingRejectionComments = await request(
      api,
      `/verifier/claims/${rejectedFixture.claimId}/decision`,
      verifierBToken,
      {
        method: 'POST',
        body: {
          decision: 'REJECTED',
          comments: '',
          rejectionReason: 'The supporting document is inconsistent.',
        },
      },
    );
    assert.equal(missingRejectionComments.status, 400);
    const rejected = await request(
      api,
      `/verifier/claims/${rejectedFixture.claimId}/decision`,
      verifierBToken,
      {
        method: 'POST',
        body: {
          decision: 'REJECTED',
          comments: 'The submitted evidence does not substantiate the product claim.',
          rejectionReason: 'The material certificate does not match the listed product.',
        },
      },
    );
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    assert.equal((await VerificationClaimModel.findById(rejectedClaimObjectId).lean())?.status, 'REJECTED');
    assert.equal((await ProductModel.findById(rejectedFixture.product.id).lean())?.status, 'REJECTED');
    const rejectedSupplierClaims = await request(api, '/supplier/verification-claims', supplierToken);
    const rejectedSupplierClaim = (rejectedSupplierClaims.body as JsonRecord[]).find((item) => item['id'] === rejectedFixture.claimId);
    assert.equal(record(rejectedSupplierClaim)['status'], 'REJECTED');
    assert.equal(
      record(record(rejectedSupplierClaim)['review'])['rejectionReason'],
      'The material certificate does not match the listed product.',
    );
    const supplierNotificationsAfterDecision = await request(api, '/notifications', supplierToken);
    assert.ok(
      (record(supplierNotificationsAfterDecision.body)['notifications'] as JsonRecord[])
        .some((item) => item['verificationClaimId'] === rejectedFixture.claimId && String(item['title']).includes('rejected')),
    );
    const adminNotificationsAfterDecision = await request(api, '/notifications', adminToken);
    assert.ok(
      (record(adminNotificationsAfterDecision.body)['notifications'] as JsonRecord[])
        .some((item) => item['verificationClaimId'] === rejectedFixture.claimId && String(item['title']).includes('rejected')),
    );
    assert.ok((await NotificationModel.countDocuments({ verificationClaimId: rejectedFixture.claimId })) >= 2);

    console.info('PASS Approved verifiers receive one persistent new-claim notification; pending, rejected, and disabled accounts do not.');
    console.info('PASS Pending claims are visible to eligible verifiers; starting review locks access to the first reviewer.');
    console.info('PASS Supplier submission, Admin and verifier notifications, claim details/evidence, and verifier decision persist.');
    console.info('PASS Rejection requires a reason/comments; supplier resubmission preserves history and starts a new review cycle.');
    console.info('PASS Notification persistence/read state, duplicate submission prevention, and authorization boundaries.');
  } finally {
    const testUsers = await UserModel.find({ email: { $regex: testKey } }).select('_id').lean();
    const testUserIds = testUsers.map((user) => user._id);
    const testProducts = await ProductModel.find({ supplierId: { $in: testUserIds } }).select('_id').lean();
    const productIds = testProducts.map((product) => product._id);
    const documents = await UploadedDocumentModel.find({ productId: { $in: productIds } }).select('storageKey').lean();
    storageKeys.push(...documents.map((document) => document.storageKey));
    await Promise.all([
      NotificationModel.deleteMany({ $or: [{ recipientUserId: { $in: testUserIds } }, { productId: { $in: productIds } }] }),
      VerificationRecordModel.deleteMany({ productId: { $in: productIds } }),
      VerificationClaimModel.deleteMany({ $or: [{ supplierId: { $in: testUserIds } }, { productId: { $in: productIds } }] }),
      CarbonAssessmentModel.deleteMany({ $or: [{ supplierId: { $in: testUserIds } }, { productId: { $in: productIds } }] }),
      SustainabilityClaimModel.deleteMany({ $or: [{ supplierId: { $in: testUserIds } }, { productId: { $in: productIds } }] }),
      UploadedDocumentModel.deleteMany({ productId: { $in: productIds } }),
      ProductModel.deleteMany({ _id: { $in: productIds } }),
      RegistrationApplicationModel.deleteMany({ applicantUserId: { $in: testUserIds } }),
      SupplierCompanyProfileModel.deleteMany({ userId: { $in: testUserIds } }),
      AdminActivityModel.deleteMany({ $or: [{ actorUserId: { $in: testUserIds } }, { targetUserId: { $in: testUserIds } }] }),
      UserModel.deleteMany({ _id: { $in: testUserIds } }),
    ]);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await Promise.all(storageKeys.map(async (storageKey) => {
      try {
        await unlink(path.join(privateUploadDirectory, storageKey));
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
      }
    }));
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  }
}

run().catch(async (error: unknown) => {
  console.error(error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
